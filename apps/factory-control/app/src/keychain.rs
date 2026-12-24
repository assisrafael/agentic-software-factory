//! The token store: the macOS Keychain. Elsewhere the token is kept in memory
//! for the run only; it is never written to a plain file.

use factory_control_core::{FolderSecrets, SecretStore};

const SERVICE: &str = "factory-control";
const ACCOUNT: &str = "server-token";

pub struct Keychain {
    #[cfg(not(target_os = "macos"))]
    memory: std::sync::Mutex<Option<String>>,
    #[cfg(not(target_os = "macos"))]
    folders: std::sync::Mutex<std::collections::HashMap<String, String>>,
}

impl Keychain {
    pub fn new() -> Self {
        Self {
            #[cfg(not(target_os = "macos"))]
            memory: Default::default(),
            #[cfg(not(target_os = "macos"))]
            folders: Default::default(),
        }
    }
}

#[cfg(target_os = "macos")]
impl SecretStore for Keychain {
    fn load(&self) -> Result<Option<String>, String> {
        use security_framework::passwords::get_generic_password;
        match get_generic_password(SERVICE, ACCOUNT) {
            Ok(bytes) => Ok(String::from_utf8(bytes).ok()),
            // errSecItemNotFound: nothing saved yet.
            Err(e) if e.code() == -25300 => Ok(None),
            Err(e) => Err(e.to_string()),
        }
    }

    fn save(&self, secret: &str) -> Result<(), String> {
        security_framework::passwords::set_generic_password(SERVICE, ACCOUNT, secret.as_bytes())
            .map_err(|e| e.to_string())
    }

    fn clear(&self) -> Result<(), String> {
        match security_framework::passwords::delete_generic_password(SERVICE, ACCOUNT) {
            Ok(()) => Ok(()),
            Err(e) if e.code() == -25300 => Ok(()),
            Err(e) => Err(e.to_string()),
        }
    }
}

#[cfg(not(target_os = "macos"))]
impl SecretStore for Keychain {
    fn load(&self) -> Result<Option<String>, String> {
        let _ = (SERVICE, ACCOUNT);
        Ok(self.memory.lock().unwrap().clone())
    }

    fn save(&self, secret: &str) -> Result<(), String> {
        *self.memory.lock().unwrap() = Some(secret.to_string());
        Ok(())
    }

    fn clear(&self) -> Result<(), String> {
        *self.memory.lock().unwrap() = None;
        Ok(())
    }
}

/// One Keychain item per factory folder: the account is the folder path.
#[cfg(target_os = "macos")]
impl FolderSecrets for Keychain {
    fn load(&self, folder: &str) -> Result<Option<String>, String> {
        use security_framework::passwords::get_generic_password;
        match get_generic_password(SERVICE, &format!("folder:{folder}")) {
            Ok(bytes) => Ok(String::from_utf8(bytes).ok()),
            Err(e) if e.code() == -25300 => Ok(None),
            Err(e) => Err(e.to_string()),
        }
    }

    fn save(&self, folder: &str, secret: &str) -> Result<(), String> {
        security_framework::passwords::set_generic_password(
            SERVICE,
            &format!("folder:{folder}"),
            secret.as_bytes(),
        )
        .map_err(|e| e.to_string())
    }

    fn clear(&self, folder: &str) -> Result<(), String> {
        match security_framework::passwords::delete_generic_password(
            SERVICE,
            &format!("folder:{folder}"),
        ) {
            Ok(()) => Ok(()),
            Err(e) if e.code() == -25300 => Ok(()),
            Err(e) => Err(e.to_string()),
        }
    }
}

#[cfg(not(target_os = "macos"))]
impl FolderSecrets for Keychain {
    fn load(&self, folder: &str) -> Result<Option<String>, String> {
        Ok(self.folders.lock().unwrap().get(folder).cloned())
    }

    fn save(&self, folder: &str, secret: &str) -> Result<(), String> {
        self.folders
            .lock()
            .unwrap()
            .insert(folder.to_string(), secret.to_string());
        Ok(())
    }

    fn clear(&self, folder: &str) -> Result<(), String> {
        self.folders.lock().unwrap().remove(folder);
        Ok(())
    }
}
