//! Reads the `ideas/` folder of a factory folder (`I00001-slug.md` files).
//!
//! Read only: the app never writes ideas. A missing folder gives no ideas, and
//! a malformed idea is reported as unreadable without stopping the others.

use crate::folder::{parse_doc, parse_list, split_sections, Section, Unreadable};
use crate::markdown::{self, Block, Span};
use std::fs;
use std::path::Path;

/// The status of an idea, in the order the app groups them.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum IdeaStatus {
    Open,
    Discussing,
    Parked,
    Promoted,
    Dropped,
}

impl IdeaStatus {
    pub const ALL: [IdeaStatus; 5] = [
        IdeaStatus::Open,
        IdeaStatus::Discussing,
        IdeaStatus::Parked,
        IdeaStatus::Promoted,
        IdeaStatus::Dropped,
    ];

    pub fn parse(text: &str) -> Option<IdeaStatus> {
        Self::ALL.into_iter().find(|s| s.as_str() == text.trim())
    }

    pub fn as_str(self) -> &'static str {
        match self {
            IdeaStatus::Open => "open",
            IdeaStatus::Discussing => "discussing",
            IdeaStatus::Parked => "parked",
            IdeaStatus::Promoted => "promoted",
            IdeaStatus::Dropped => "dropped",
        }
    }
}

/// A markdown table of the analysis section, as plain cell text.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct IdeaTable {
    pub header: Vec<String>,
    pub rows: Vec<Vec<String>>,
}

/// One idea.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Idea {
    /// `I00001`.
    pub id: String,
    pub title: String,
    pub status: IdeaStatus,
    /// Ids of the projects this idea was promoted to.
    pub promoted_to: Vec<String>,
    /// Sections in file order (summary, decisions, leaning, rejected, open
    /// questions, analysis, and any other `## ` block).
    pub sections: Vec<Section>,
    /// Tables found in the analysis section.
    pub analysis_tables: Vec<IdeaTable>,
}

impl Idea {
    /// The section called `heading` (case-insensitive).
    pub fn section(&self, heading: &str) -> Option<&str> {
        self.sections
            .iter()
            .find(|s| s.heading.eq_ignore_ascii_case(heading))
            .map(|s| s.text.as_str())
    }
}

/// Ideas of one status.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct IdeaGroup {
    pub status: IdeaStatus,
    pub ideas: Vec<Idea>,
}

/// Groups ideas by status, in the fixed status order; empty groups are kept.
pub fn group_ideas(ideas: &[Idea]) -> Vec<IdeaGroup> {
    IdeaStatus::ALL
        .into_iter()
        .map(|status| IdeaGroup {
            status,
            ideas: ideas
                .iter()
                .filter(|i| i.status == status)
                .cloned()
                .collect(),
        })
        .collect()
}

/// `I00001` from `I00001-slug`; `None` when the name is not an idea file name.
fn idea_id(stem: &str) -> Option<String> {
    let id = stem.split('-').next()?;
    let digits = id.strip_prefix('I')?;
    (digits.len() == 5 && digits.chars().all(|c| c.is_ascii_digit())).then(|| id.to_string())
}

fn spans_text(spans: &[Span]) -> String {
    spans.iter().map(|s| s.text.as_str()).collect()
}

fn tables_of(text: &str) -> Vec<IdeaTable> {
    fn walk(blocks: &[Block], out: &mut Vec<IdeaTable>) {
        for b in blocks {
            match b {
                Block::Table { header, rows } => out.push(IdeaTable {
                    header: header.iter().map(|c| spans_text(c)).collect(),
                    rows: rows
                        .iter()
                        .map(|r| r.iter().map(|c| spans_text(c)).collect())
                        .collect(),
                }),
                Block::Quote(inner) => walk(inner, out),
                _ => {}
            }
        }
    }
    let mut out = Vec::new();
    walk(&markdown::parse(text), &mut out);
    out
}

fn read_idea(path: &Path, id: String) -> Result<Idea, String> {
    let bytes = fs::read(path).map_err(|e| e.to_string())?;
    let text = String::from_utf8(bytes).map_err(|_| "not valid UTF-8 text".to_string())?;
    let doc = parse_doc(&text)?;
    let status = match doc.frontmatter.get("status") {
        None => IdeaStatus::Open,
        Some(s) => IdeaStatus::parse(s).ok_or_else(|| format!("\"{s}\" is not an idea status"))?,
    };
    let promoted_to = doc
        .frontmatter
        .get("promoted_to")
        .map(|v| parse_list(v))
        .unwrap_or_default();
    let title = doc
        .body
        .lines()
        .find_map(|l| l.strip_prefix("# "))
        .map(|t| t.trim().to_string())
        .filter(|t| !t.is_empty())
        .unwrap_or_else(|| id.clone());
    let sections = split_sections(&doc.body);
    let analysis_tables = sections
        .iter()
        .find(|s| s.heading.eq_ignore_ascii_case("analysis"))
        .map(|s| tables_of(&s.text))
        .unwrap_or_default();
    Ok(Idea {
        id,
        title,
        status,
        promoted_to,
        sections,
        analysis_tables,
    })
}

/// Reads `<root>/ideas`, ordered by id. Files that are not `I00000*.md` are
/// ignored; a broken idea is returned in the second list.
pub fn read_ideas(root: &Path) -> (Vec<Idea>, Vec<Unreadable>) {
    let mut ideas = Vec::new();
    let mut bad = Vec::new();
    let Ok(rd) = fs::read_dir(root.join("ideas")) else {
        return (ideas, bad);
    };
    let mut files: Vec<_> = rd
        .filter_map(|e| e.ok())
        .filter(|e| e.file_type().map(|t| t.is_file()).unwrap_or(false))
        .map(|e| e.path())
        .filter(|p| p.extension().and_then(|e| e.to_str()) == Some("md"))
        .collect();
    files.sort();
    for path in files {
        let stem = path
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or_default();
        let Some(id) = idea_id(stem) else { continue };
        match read_idea(&path, id) {
            Ok(i) => ideas.push(i),
            Err(reason) => bad.push(Unreadable {
                path,
                reason: format!("could not read: {reason}"),
            }),
        }
    }
    (ideas, bad)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::folder::read_folder;
    use std::path::PathBuf;

    fn fixture(tag: &str) -> PathBuf {
        let root = std::env::temp_dir().join(format!("fc-ideas-{tag}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(root.join("ideas")).unwrap();
        let w = |name: &str, text: &str| fs::write(root.join("ideas").join(name), text).unwrap();
        w(
            "I00001-first.md",
            "---\nstatus: open\npromoted_to: []\n---\n\n# First\n\n## Summary\nS1\n\n## Open questions\nQ?\n",
        );
        w(
            "I00002-second.md",
            "---\nstatus: promoted   # done\npromoted_to: [APP, UIX]\n---\n\n# Second\n\n## Summary\nS2\n\n## Decisions\nD\n\n## Analysis\nText\n\n| Option | Cost |\n|---|---|\n| **A** | low |\n| B | `high` |\n",
        );
        w(
            "I00003-third.md",
            "---\nstatus: parked\npromoted_to:\n  - X\n---\n\n# Third\n",
        );
        w("I00004-broken.md", "no frontmatter\n");
        w("I00005-bad-status.md", "---\nstatus: weird\n---\n\n# Bad\n");
        w("notes.md", "ignored");
        root
    }

    #[test]
    fn groups_by_status() {
        let d = read_folder(&fixture("group"));
        let groups = group_ideas(&d.ideas);
        let summary: Vec<(&str, Vec<&str>)> = groups
            .iter()
            .map(|g| {
                (
                    g.status.as_str(),
                    g.ideas.iter().map(|i| i.id.as_str()).collect(),
                )
            })
            .collect();
        assert_eq!(
            summary,
            [
                ("open", vec!["I00001"]),
                ("discussing", vec![]),
                ("parked", vec!["I00003"]),
                ("promoted", vec!["I00002"]),
                ("dropped", vec![]),
            ]
        );
    }

    #[test]
    fn promoted_idea_carries_its_projects() {
        let d = read_folder(&fixture("promo"));
        let i = d.ideas.iter().find(|i| i.id == "I00002").unwrap();
        assert_eq!(i.promoted_to, ["APP", "UIX"]);
        assert_eq!(i.title, "Second");
        assert_eq!(i.section("summary"), Some("S2"));
        assert_eq!(i.section("Decisions"), Some("D"));
        let third = d.ideas.iter().find(|i| i.id == "I00003").unwrap();
        assert_eq!(third.promoted_to, ["X"]);
        assert!(d.ideas[0].promoted_to.is_empty());
    }

    #[test]
    fn analysis_tables_are_rows_and_cells() {
        let d = read_folder(&fixture("tables"));
        let i = d.ideas.iter().find(|i| i.id == "I00002").unwrap();
        assert_eq!(i.analysis_tables.len(), 1);
        let t = &i.analysis_tables[0];
        assert_eq!(t.header, ["Option", "Cost"]);
        assert_eq!(t.rows, [["A", "low"], ["B", "high"]]);
        assert!(d.ideas[0].analysis_tables.is_empty());
    }

    #[test]
    fn broken_idea_is_unreadable_and_the_rest_are_read() {
        let d = read_folder(&fixture("broken"));
        let ids: Vec<&str> = d.ideas.iter().map(|i| i.id.as_str()).collect();
        assert_eq!(ids, ["I00001", "I00002", "I00003"]);
        let bad: Vec<String> = d
            .unreadable
            .iter()
            .map(|u| u.path.file_name().unwrap().to_string_lossy().into_owned())
            .collect();
        assert_eq!(bad, ["I00004-broken.md", "I00005-bad-status.md"]);
        assert!(d.unreadable[0].reason.starts_with("could not read"));
    }

    #[test]
    fn missing_ideas_folder_gives_no_ideas() {
        let root = std::env::temp_dir().join(format!("fc-ideas-none-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(&root).unwrap();
        let d = read_folder(&root);
        assert!(d.ideas.is_empty() && d.unreadable.is_empty());
    }
}
