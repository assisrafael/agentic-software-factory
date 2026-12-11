//! Logic of the factory control app. No UI dependencies, so it builds and
//! tests on any platform.

pub mod board;
pub mod client;
pub mod connection;
pub mod container;
pub mod control;
pub mod dashboard;
pub mod deps;
pub mod detail;
pub mod error;
pub mod folder;
pub mod forms;
pub mod gardener;
pub mod graph_view;
pub mod ideas;
pub mod layout;
pub mod log_view;
pub mod markdown;
pub mod models;
pub mod offline;
pub mod pairing;
pub mod question_form;
pub mod session;
pub mod state;
pub mod stream;
pub mod watch;

pub use board::{
    cards, group, is_limited, limit_cards, short_id, short_title, split_chips, waiting_on,
    BoardData, Card, CardColumn, Column, Filter, Order, CARD_TITLE_MAX, CHIP_LIMIT, COLUMN_LIMIT,
};
pub use client::{Client, ConnectionSettings, SUPPORTED_API_VERSION};
pub use connection::{
    load_settings, save_settings, test_connection, ConnectionState, ConnectionTag, Form, FormError,
    Page, Remembered, SecretStore,
};
pub use container::{
    BoxConfig, BoxControl, BoxState, CommandRunner, SystemRunner, Token as ServerToken,
};
pub use control::{
    box_config, confirm_stop, setup_instruction, wait_for_server, Button, ControlView,
};
pub use dashboard::{money, DashboardView, Link};
pub use deps::{dependencies, DepLink, Dependencies};
pub use detail::{Back, DepLine, DetailView, Navigator};
pub use error::ClientError;
pub use folder::{read_folder, FolderData, Section, Unreadable};
pub use forms::{
    action_label, actions_for, confirm_project_action, confirm_task_action, project_action_label,
    project_actions_for, task_action_block, Confirmation, Pending, PendingAction, ProjectForm,
    TaskForm,
};
pub use gardener::{read_gardener, GardenerRecord, GardenerStatus, GardenerView};
pub use graph_view::{focus_choices, GraphEdgeView, GraphNodeView, GraphView, Viewport};
pub use ideas::{group_ideas, read_ideas, Idea, IdeaGroup, IdeaStatus, IdeaTable};
pub use layout::{layout, EdgeRoute, Layout, LayoutConfig, LayoutError, NodePlacement};
pub use log_view::{new_lines, parse_line, LogLevel, LogLine, LogView, MAX_LINES};
pub use models::*;
pub use offline::{control_banner, validate_folder, Snapshot};
pub use pairing::{
    connect_folder, forget_folder, now_ms, pairing_path, parse_iso_ms, parse_pairing, read_pairing,
    Connected, FolderSecrets, PairingFile, PairingProblem, RecentFolders, Via,
};
pub use question_form::QuestionForm;
pub use session::{
    allowed_file, discuss_disabled_reason, file_link, idea_discussion_prompt, Answer, Conversation,
    Item, PendingQuestion, QuestionItem, QuestionOption, Session, SessionEvent, SessionFlow,
    SessionInfo, SessionState, ToolStatus,
};
pub use state::{
    heartbeat_age, is_running, read_state, read_state_at, tail_events, tail_lines, DispatcherFiles,
    HEARTBEAT_FRESH_S, NOT_AVAILABLE_OFFLINE,
};
pub use stream::{StreamConfig, StreamKind, StreamMessage, StreamReader};
pub use watch::{classify, FolderWatcher, WatchConfig, WatchEvent, WatchMode};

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
