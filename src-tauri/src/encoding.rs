use crate::error::{AppError, AppResult};
use chardetng::EncodingDetector;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum TextEncoding {
    Utf8,
    Utf16Le,
    Utf16Be,
    Gb18030,
    Big5,
    ShiftJis,
    Windows1252,
    Ibm866,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum LineEnding {
    Lf,
    Crlf,
}

impl TextEncoding {
    #[allow(dead_code)]
    pub fn label(self) -> &'static str {
        match self {
            Self::Utf8 => "UTF-8",
            Self::Utf16Le => "UTF-16 LE",
            Self::Utf16Be => "UTF-16 BE",
            Self::Gb18030 => "GB18030",
            Self::Big5 => "Big5",
            Self::ShiftJis => "Shift-JIS",
            Self::Windows1252 => "Windows-1252",
            Self::Ibm866 => "IBM866",
        }
    }

    #[allow(dead_code)]
    pub fn from_label(label: &str) -> AppResult<Self> {
        let normalized = label.trim().to_ascii_lowercase().replace('_', "-");
        let encoding = match normalized.as_str() {
            "utf-8" | "utf8" => Self::Utf8,
            "utf-16le" | "utf16le" => Self::Utf16Le,
            "utf-16be" | "utf16be" => Self::Utf16Be,
            "gb18030" | "gbk" | "gb2312" => Self::Gb18030,
            "big5" => Self::Big5,
            "shift-jis" | "shiftjis" | "sjis" => Self::ShiftJis,
            "windows-1252" | "windows1252" => Self::Windows1252,
            "ibm866" => Self::Ibm866,
            other => {
                return Err(AppError::new(
                    "unknown_encoding",
                    format!("Unsupported encoding: {other}"),
                ));
            }
        };
        Ok(encoding)
    }

    fn to_encoding(self) -> &'static encoding_rs::Encoding {
        match self {
            Self::Utf8 => encoding_rs::UTF_8,
            Self::Utf16Le => encoding_rs::UTF_16LE,
            Self::Utf16Be => encoding_rs::UTF_16BE,
            Self::Gb18030 => encoding_rs::GB18030,
            Self::Big5 => encoding_rs::BIG5,
            Self::ShiftJis => encoding_rs::SHIFT_JIS,
            Self::Windows1252 => encoding_rs::WINDOWS_1252,
            Self::Ibm866 => encoding_rs::IBM866,
        }
    }

    fn from_encoding(encoding: &'static encoding_rs::Encoding) -> Self {
        match encoding.name() {
            "UTF-16LE" => Self::Utf16Le,
            "UTF-16BE" => Self::Utf16Be,
            "GBK" | "gb18030" | "GB18030" => Self::Gb18030,
            "Big5" => Self::Big5,
            "Shift_JIS" => Self::ShiftJis,
            "windows-1252" => Self::Windows1252,
            "IBM866" => Self::Ibm866,
            _ => Self::Utf8,
        }
    }
}

impl LineEnding {
    #[allow(dead_code)]
    pub fn label(self) -> &'static str {
        match self {
            Self::Lf => "LF",
            Self::Crlf => "CRLF",
        }
    }
}

#[derive(Debug, Clone)]
pub struct DecodedText {
    pub text: String,
    pub encoding: TextEncoding,
    pub bom: bool,
    pub line_ending: LineEnding,
    pub had_decode_errors: bool,
}

pub fn decode_bytes(bytes: &[u8]) -> DecodedText {
    let (encoding, bom, payload) = if bytes.starts_with(&[0xEF, 0xBB, 0xBF]) {
        (TextEncoding::Utf8, true, &bytes[3..])
    } else if bytes.starts_with(&[0xFF, 0xFE]) {
        (TextEncoding::Utf16Le, true, &bytes[2..])
    } else if bytes.starts_with(&[0xFE, 0xFF]) {
        (TextEncoding::Utf16Be, true, &bytes[2..])
    } else {
        let mut detector = EncodingDetector::new();
        detector.feed(bytes, true);
        let detected = detector.guess(None, true);
        (TextEncoding::from_encoding(detected), false, bytes)
    };

    let (decoded, _, had_errors) = encoding.to_encoding().decode(payload);
    let line_ending = detect_line_ending(bytes);
    DecodedText {
        text: normalize_to_lf(&decoded),
        encoding,
        bom,
        line_ending,
        had_decode_errors: had_errors,
    }
}

pub fn encode_text(
    text: &str,
    encoding: TextEncoding,
    bom: bool,
    line_ending: LineEnding,
) -> AppResult<Vec<u8>> {
    let normalized = apply_line_ending(text, line_ending);
    let (encoded, _, had_errors) = encoding.to_encoding().encode(&normalized);
    if had_errors {
        return Err(AppError::new(
            "encoding_failed",
            format!(
                "Text contains characters that {} cannot represent.",
                encoding.label()
            ),
        ));
    }

    let mut bytes = Vec::with_capacity(encoded.len() + 3);
    if bom {
        match encoding {
            TextEncoding::Utf8 => bytes.extend_from_slice(&[0xEF, 0xBB, 0xBF]),
            TextEncoding::Utf16Le => bytes.extend_from_slice(&[0xFF, 0xFE]),
            TextEncoding::Utf16Be => bytes.extend_from_slice(&[0xFE, 0xFF]),
            _ => {}
        }
    }
    bytes.extend_from_slice(&encoded);
    Ok(bytes)
}

pub fn detect_line_ending(bytes: &[u8]) -> LineEnding {
    let crlf = bytes.windows(2).filter(|pair| pair == b"\r\n").count();
    let lf = bytes.iter().filter(|byte| **byte == b'\n').count();
    if crlf > lf.saturating_sub(crlf) {
        LineEnding::Crlf
    } else {
        LineEnding::Lf
    }
}

pub fn normalize_to_lf(text: &str) -> String {
    text.replace("\r\n", "\n").replace('\r', "\n")
}

pub fn apply_line_ending(text: &str, line_ending: LineEnding) -> String {
    let normalized = normalize_to_lf(text);
    match line_ending {
        LineEnding::Lf => normalized,
        LineEnding::Crlf => normalized.replace('\n', "\r\n"),
    }
}

pub fn revision_for_bytes(bytes: &[u8]) -> String {
    let digest = Sha256::digest(bytes);
    format!("sha256:{}", hex::encode(digest))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn detects_and_preserves_crlf() {
        let bytes = b"line one\r\nline two\r\n";
        assert_eq!(detect_line_ending(bytes), LineEnding::Crlf);
        assert_eq!(
            apply_line_ending("one\ntwo", LineEnding::Crlf),
            "one\r\ntwo"
        );
    }

    #[test]
    fn round_trips_utf8_bom() {
        let bytes = encode_text("hello\nworld", TextEncoding::Utf8, true, LineEnding::Lf).unwrap();
        assert!(bytes.starts_with(&[0xEF, 0xBB, 0xBF]));
        let decoded = decode_bytes(&bytes);
        assert_eq!(decoded.text, "hello\nworld");
        assert_eq!(decoded.encoding, TextEncoding::Utf8);
        assert!(decoded.bom);
    }

    #[test]
    fn reports_unrepresentable_characters() {
        let error = encode_text(
            "quiet 漢字",
            TextEncoding::Windows1252,
            false,
            LineEnding::Lf,
        )
        .unwrap_err();
        assert_eq!(error.code, "encoding_failed");
    }
}
