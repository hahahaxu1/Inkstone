use serde::Serialize;
use std::io;

pub type AppResult<T> = Result<T, AppError>;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppError {
    pub code: String,
    pub message: String,
}

impl AppError {
    pub fn new(code: impl Into<String>, message: impl Into<String>) -> Self {
        Self {
            code: code.into(),
            message: message.into(),
        }
    }

    pub fn invalid_path(message: impl Into<String>) -> Self {
        Self::new("invalid_path", message)
    }

    pub fn conflict(message: impl Into<String>) -> Self {
        Self::new("document_conflict", message)
    }
}

impl From<io::Error> for AppError {
    fn from(value: io::Error) -> Self {
        let code = match value.kind() {
            io::ErrorKind::PermissionDenied => "permission_denied",
            io::ErrorKind::NotFound => "not_found",
            io::ErrorKind::AlreadyExists => "already_exists",
            io::ErrorKind::InvalidInput | io::ErrorKind::InvalidData => "invalid_path",
            _ => "io_error",
        };
        Self::new(code, value.to_string())
    }
}

impl From<serde_json::Error> for AppError {
    fn from(value: serde_json::Error) -> Self {
        Self::new("invalid_json", value.to_string())
    }
}
