//! Errors of the server client. Each failure kind is its own variant and no
//! message ever contains the token.

use std::fmt;

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ClientError {
    /// The server refused the token (HTTP 401).
    Unauthorized,
    /// The server could not be reached (closed port, unknown host, timeout).
    Unreachable { address: String, reason: String },
    /// The server speaks an API version this client does not support.
    UnsupportedVersion { found: String, supported: String },
    /// The server answered, but not with data of the documented shape.
    BadData(String),
    /// Unknown route, project or task (HTTP 404).
    NotFound(String),
    /// The engine refused a write (HTTP 409); the text says why.
    Refused(String),
    /// The server rejected the request body (HTTP 400 or 413).
    Invalid(String),
    /// Any other error answer from the server.
    Server { status: u16, message: String },
}

impl fmt::Display for ClientError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Unauthorized => write!(
                f,
                "the server refused the token; check the token in the connection settings"
            ),
            Self::Unreachable { address, reason } => {
                write!(f, "cannot reach the server at {address}: {reason}")
            }
            Self::UnsupportedVersion { found, supported } => {
                write!(
                    f,
                    "the server speaks API version {found}, this app supports {supported}"
                )
            }
            Self::BadData(why) => write!(f, "the server sent data the app cannot read: {why}"),
            Self::NotFound(what) => write!(f, "not found: {what}"),
            Self::Refused(why) => write!(f, "{why}"),
            Self::Invalid(why) => write!(f, "the server rejected the request: {why}"),
            Self::Server { status, message } => {
                write!(f, "the server answered {status}: {message}")
            }
        }
    }
}

impl std::error::Error for ClientError {}
