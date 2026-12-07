//! Logic of the factory control app. No UI dependencies, so it builds and
//! tests on any platform.

pub mod markdown;

/// Returns the one-line title the app shows for a factory folder.
pub fn app_title(factory: &str) -> String {
    let name = factory.trim();
    if name.is_empty() {
        "factory control".to_string()
    } else {
        format!("factory control - {name}")
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn title_without_a_factory_name() {
        assert_eq!(app_title("  "), "factory control");
    }

    #[test]
    fn title_with_a_factory_name() {
        assert_eq!(app_title(" demo "), "factory control - demo");
    }
}
