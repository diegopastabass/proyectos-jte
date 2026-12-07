//! Simula equipos MT: envía eventos `'z'` con valores al azar para los bloques
//! de cada equipo de un `devices.toml` y espera la confirmación.
//!
//! ```text
//! cargo run -p mtgate --example sim -- 127.0.0.1:7110 devices.toml [--interval 5] [--count 0] [--only SSR_RANGUIL] [--logger 0]
//! ```
//!
//! `--count 0` envía sin parar. `--logger N` envía loggers `'z'` de N registros
//! (uno por minuto hacia atrás) en lugar de eventos.

use std::net::{SocketAddr, UdpSocket};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use anyhow::{Context, Result};
use chrono::{Datelike, Timelike};
use mt_config::Config;
use mt_config::model::{FormatName, SpaceName};
use mt_proto::{Address, Block, Frame, Header, Kind, PackedTime, Rtu, Space, ZEvent, ZLogger, ZRecord};

fn main() -> Result<()> {
    let mut args: Vec<String> = std::env::args().skip(1).collect();
    let mut opt = |name: &str| {
        let i = args.iter().position(|a| a == name)?;
        args.remove(i);
        Some(args.remove(i))
    };
    let interval: u64 = opt("--interval").map_or(Ok(5), |v| v.parse())?;
    let count: u64 = opt("--count").map_or(Ok(0), |v| v.parse())?;
    let only = opt("--only");
    let logger: u8 = opt("--logger").map_or(Ok(0), |v| v.parse())?;
    let target: SocketAddr = args.first().context("falta la dirección destino")?.parse()?;
    let toml = std::fs::read_to_string(args.get(1).context("falta devices.toml")?)?;
    let config = Config::from_toml(&toml)?;

    let socket = UdpSocket::bind("0.0.0.0:0")?;
    socket.set_read_timeout(Some(Duration::from_secs(2)))?;
    let mut rng = Rng::new();
    let devices: Vec<_> =
        config.devices.iter().filter(|d| d.enabled && only.as_ref().is_none_or(|n| &d.name == n)).collect();
    let mut frame_ids: Vec<u16> = devices.iter().map(|_| (rng.next() as u16).max(1)).collect();

    let mut round = 0;
    loop {
        round += 1;
        for (device, frame_id) in devices.iter().zip(frame_ids.iter_mut()) {
            let event = random_event(device, &mut rng, 0);
            if event.blocks.is_empty() {
                continue;
            }
            *frame_id = frame_id.wrapping_add(1);
            let data = if logger == 0 {
                event.encode_data()
            } else {
                let records = (0..logger)
                    .rev()
                    .map(|ago| {
                        let e = random_event(device, &mut rng, i64::from(ago));
                        ZRecord { timestamp: e.timestamp, values: e.values }
                    })
                    .collect();
                ZLogger { slave: event.slave, blocks: event.blocks.clone(), records }.encode_data()
            };
            let body = Rtu { slave: Some(event.slave), function: b'z', data: &data }.encode();
            let header = Header {
                receiver: match target.ip() {
                    std::net::IpAddr::V4(ip) => Address(ip.octets()),
                    _ => Address::ZERO,
                },
                sender: device.serial,
                frame_id: *frame_id,
                mode_a: 0,
                mode_b: 0,
                len: body.len() as u16,
            };
            let mut bytes = header.encode().to_vec();
            bytes.extend(body);
            socket.send_to(&bytes, target)?;
            let acked = wait_ack(&socket, *frame_id);
            println!(
                "{:<28} id {:#06x} {:>3} registros{}  {}",
                device.name,
                frame_id,
                event.values.len(),
                if logger == 0 { String::new() } else { format!(" x {logger} (logger)") },
                if acked { "confirmada" } else { "SIN CONFIRMACIÓN" }
            );
        }
        if count != 0 && round >= count {
            return Ok(());
        }
        std::thread::sleep(Duration::from_secs(interval));
    }
}

fn wait_ack(socket: &UdpSocket, frame_id: u16) -> bool {
    let mut buf = [0u8; 1500];
    while let Ok((n, _)) = socket.recv_from(&mut buf) {
        if let Ok(f) = Frame::parse(&buf[..n])
            && f.kind() == Kind::Confirmation
            && f.header.frame_id == frame_id
        {
            return true;
        }
    }
    false
}

/// Un bloque del evento por cada bloque configurado, con valores verosímiles,
/// fechado `minutes_ago` minutos antes de ahora.
fn random_event(device: &mt_config::Device, rng: &mut Rng, minutes_ago: i64) -> ZEvent {
    let mut blocks = Vec::new();
    let mut values = Vec::new();
    for b in device.blocks.iter().filter(|b| b.enabled) {
        let space = match b.space {
            SpaceName::Registers => Space::Registers,
            SpaceName::AnalogInputs => Space::AnalogInputs,
            _ => continue,
        };
        let format = b.format.format();
        let registers = match b.format {
            FormatName::Bool => u32::from(b.size).div_ceil(16),
            _ => u32::from(b.size) * format.words() as u32,
        };
        blocks.push(Block { space, address: b.address, count: registers });
        let lo_hi = b.dreg_order.or(device.dreg_order) == Some(mt_config::model::WordOrderName::LoHi);
        let pair = |v: u32| if lo_hi { [v as u16, (v >> 16) as u16] } else { [(v >> 16) as u16, v as u16] };
        for _ in 0..u32::from(b.size).min(registers) {
            match b.format {
                FormatName::Float4 => values.extend(pair(((rng.next() % 100_000) as f32 / 100.0).to_bits())),
                FormatName::Long4 | FormatName::Int4 => values.extend(pair((rng.next() % 100_000) as u32)),
                FormatName::Bool => values.push(rng.next() as u16),
                _ => values.extend((0..format.words()).map(|_| (rng.next() % 1000) as u16)),
            }
        }
        values.resize(blocks.iter().map(|b| b.count as usize).sum(), 0);
    }
    let now = chrono::Local::now() - chrono::Duration::minutes(minutes_ago);
    ZEvent {
        slave: device.blocks.first().map_or(1, |b| b.slave_id),
        timestamp: PackedTime {
            year: now.year() as u16,
            month: now.month() as u8,
            day: now.day() as u8,
            hour: now.hour() as u8,
            minute: now.minute() as u8,
            second: now.second() as u8,
            millis: (now.nanosecond() / 1_000_000).min(999) as u16,
        },
        blocks,
        values,
    }
}

/// xorshift64: suficiente para valores de prueba, sin dependencias.
struct Rng(u64);

impl Rng {
    fn new() -> Rng {
        Rng(SystemTime::now().duration_since(UNIX_EPOCH).map_or(1, |d| d.as_nanos() as u64) | 1)
    }

    fn next(&mut self) -> u64 {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        self.0
    }
}
