//! Markdown into simple blocks a screen can draw.
//!
//! The model is small on purpose: headings, paragraphs of styled spans,
//! lists (with checkboxes), code blocks, quotes, tables and rules. Anything
//! else degrades to plain text. Raw HTML is never passed through: it becomes
//! plain text, so a UI that draws the text shows the tags literally.

use pulldown_cmark::{CodeBlockKind, Event, Options, Parser, Tag, TagEnd};

/// Where a link goes.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum LinkTarget {
    /// Another task, by name (the file stem of a relative `.md` link, or
    /// the target of a `task:` link). The UI navigates inside the app.
    Task(String),
    /// Any other destination, as written.
    External(String),
}

/// A run of text with one style.
#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub struct Span {
    pub text: String,
    pub bold: bool,
    pub italic: bool,
    pub code: bool,
    pub link: Option<LinkTarget>,
}

/// One item of a list. `checked` is set for task-list items (`- [x]`).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ListItem {
    pub checked: Option<bool>,
    pub blocks: Vec<Block>,
}

/// A displayable block.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Block {
    Heading {
        level: u8,
        spans: Vec<Span>,
    },
    Paragraph(Vec<Span>),
    List {
        ordered: bool,
        /// Number of the first item of an ordered list.
        start: u64,
        items: Vec<ListItem>,
    },
    CodeBlock {
        /// The info string after the opening fence, empty when none.
        language: String,
        text: String,
    },
    Quote(Vec<Block>),
    Table {
        header: Vec<Vec<Span>>,
        rows: Vec<Vec<Vec<Span>>>,
    },
    Rule,
}

/// Parses markdown into blocks. Never panics, whatever the input.
pub fn parse(markdown: &str) -> Vec<Block> {
    parse_with(markdown, false)
}

/// `keep_lines` keeps a line break inside a paragraph as `\n` instead of a
/// space, so the caller can tell a run of short lines from one wrapped line.
fn parse_with(markdown: &str, keep_lines: bool) -> Vec<Block> {
    let options = Options::ENABLE_TABLES | Options::ENABLE_TASKLISTS;
    let mut b = Builder::new();
    b.keep_lines = keep_lines;
    for event in Parser::new_ext(markdown, options) {
        b.event(event);
    }
    b.finish()
}

/// Parses a task or project file: a leading `---` front matter block is
/// dropped, the rest is parsed like [`parse`].
pub fn parse_document(text: &str) -> Vec<Block> {
    parse(strip_front_matter(text))
}

/// One titled section of a task or project file (a `##` heading and what follows).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Section {
    pub title: String,
    pub blocks: Vec<Block>,
}

/// A task or project file split for the page: the text before the first
/// section, then one entry per `##` section.
#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub struct Document {
    pub intro: Vec<Block>,
    pub sections: Vec<Section>,
}

/// The plain text of a run of spans.
pub fn spans_text(spans: &[Span]) -> String {
    spans.iter().map(|s| s.text.as_str()).collect()
}

/// How many lines a section shows: one per list item, one per other block.
pub fn line_count(blocks: &[Block]) -> usize {
    blocks
        .iter()
        .map(|b| match b {
            Block::List { items, .. } => items.len(),
            _ => 1,
        })
        .sum()
}

/// Splits a paragraph at its line breaks into one span run per non-empty line.
fn split_lines(spans: &[Span]) -> Vec<Vec<Span>> {
    let mut lines: Vec<Vec<Span>> = vec![Vec::new()];
    for s in spans {
        if s.code || !s.text.contains('\n') {
            if let Some(last) = lines.last_mut() {
                last.push(s.clone());
            }
            continue;
        }
        for (i, part) in s.text.split('\n').enumerate() {
            if i > 0 {
                lines.push(Vec::new());
            }
            if !part.is_empty() {
                if let Some(last) = lines.last_mut() {
                    last.push(Span {
                        text: part.to_string(),
                        ..s.clone()
                    });
                }
            }
        }
    }
    lines.retain(|l| !l.is_empty());
    lines
}

/// Turns a multi-line paragraph into a list, one item per line.
fn lines_to_list(blocks: Vec<Block>) -> Vec<Block> {
    blocks
        .into_iter()
        .map(|b| match b {
            Block::Paragraph(spans) if spans.iter().any(|s| !s.code && s.text.contains('\n')) => {
                let items: Vec<ListItem> = split_lines(&spans)
                    .into_iter()
                    .map(|l| ListItem {
                        checked: None,
                        blocks: vec![Block::Paragraph(l)],
                    })
                    .collect();
                Block::List {
                    ordered: false,
                    start: 1,
                    items,
                }
            }
            other => other,
        })
        .collect()
}

/// Replaces line breaks inside paragraphs by spaces (the usual markdown reading).
fn lines_to_spaces(blocks: Vec<Block>) -> Vec<Block> {
    blocks
        .into_iter()
        .map(|b| match b {
            Block::Paragraph(mut spans) => {
                for s in spans.iter_mut().filter(|s| !s.code) {
                    s.text = s.text.replace('\n', " ");
                }
                Block::Paragraph(spans)
            }
            other => other,
        })
        .collect()
}

/// Parses a task or project file for the page. A first `#` heading equal to
/// `title` is dropped (the page shows the title once); the rest is split at
/// `##` headings. In a section whose title mentions "criteria", a paragraph
/// of one item per line becomes a list.
pub fn parse_sections(text: &str, title: &str) -> Document {
    let mut blocks = parse_with(strip_front_matter(text), true)
        .into_iter()
        .peekable();
    let wanted = title.trim().to_lowercase();
    if let Some(Block::Heading { level: 1, spans }) = blocks.peek() {
        if spans_text(spans).trim().to_lowercase() == wanted {
            blocks.next();
        }
    }
    let mut doc = Document::default();
    let mut current: Option<Section> = None;
    for block in blocks {
        match block {
            Block::Heading { level: 2, spans } => {
                if let Some(done) = current.take() {
                    doc.sections.push(done);
                }
                current = Some(Section {
                    title: spans_text(&spans).trim().to_string(),
                    blocks: Vec::new(),
                });
            }
            other => match current.as_mut() {
                Some(sec) => sec.blocks.push(other),
                None => doc.intro.push(other),
            },
        }
    }
    doc.sections.extend(current);
    doc.intro = lines_to_spaces(doc.intro);
    for sec in &mut doc.sections {
        let blocks = std::mem::take(&mut sec.blocks);
        sec.blocks = if sec.title.to_lowercase().contains("criteria") {
            lines_to_list(blocks)
        } else {
            lines_to_spaces(blocks)
        };
    }
    doc
}

fn strip_front_matter(text: &str) -> &str {
    let text = text.strip_prefix('\u{feff}').unwrap_or(text);
    let Some(rest) = text
        .strip_prefix("---\n")
        .or_else(|| text.strip_prefix("---\r\n"))
    else {
        return text;
    };
    let mut offset = 0;
    for line in rest.split_inclusive('\n') {
        offset += line.len();
        if line.trim_end() == "---" {
            return &rest[offset..];
        }
    }
    // No closing line: not front matter.
    text
}

fn link_target(dest: &str) -> LinkTarget {
    if let Some(name) = dest.strip_prefix("task:") {
        return LinkTarget::Task(name.to_string());
    }
    let path = dest.split(['#', '?']).next().unwrap_or("");
    let has_scheme = path.contains("://") || path.starts_with("mailto:");
    if !has_scheme && !path.starts_with('/') {
        if let Some(stem) = path.strip_suffix(".md") {
            let name = stem.rsplit('/').next().unwrap_or(stem);
            if !name.is_empty() {
                return LinkTarget::Task(name.to_string());
            }
        }
    }
    LinkTarget::External(dest.to_string())
}

struct TableState {
    header: Vec<Vec<Span>>,
    rows: Vec<Vec<Vec<Span>>>,
    row: Vec<Vec<Span>>,
}

struct ListState {
    ordered: bool,
    start: u64,
    items: Vec<ListItem>,
}

struct Builder {
    /// Open containers (document, quotes, list items); blocks go to the last.
    containers: Vec<Vec<Block>>,
    lists: Vec<ListState>,
    items_checked: Vec<Option<bool>>,
    spans: Vec<Span>,
    bold: u32,
    italic: u32,
    links: Vec<LinkTarget>,
    code: Option<(String, String)>,
    table: Option<TableState>,
    heading: Option<u8>,
    keep_lines: bool,
}

impl Builder {
    fn new() -> Self {
        Builder {
            containers: vec![Vec::new()],
            lists: Vec::new(),
            items_checked: Vec::new(),
            spans: Vec::new(),
            bold: 0,
            italic: 0,
            links: Vec::new(),
            code: None,
            table: None,
            heading: None,
            keep_lines: false,
        }
    }

    fn push_block(&mut self, block: Block) {
        if let Some(top) = self.containers.last_mut() {
            top.push(block);
        }
    }

    fn push_span(&mut self, text: &str, code: bool) {
        if text.is_empty() {
            return;
        }
        let span = Span {
            text: text.to_string(),
            bold: self.bold > 0,
            italic: self.italic > 0,
            code,
            link: self.links.last().cloned(),
        };
        if let Some(last) = self.spans.last_mut() {
            if last.bold == span.bold
                && last.italic == span.italic
                && last.code == span.code
                && last.link == span.link
            {
                last.text.push_str(&span.text);
                return;
            }
        }
        self.spans.push(span);
    }

    /// Turns pending text (a tight list item has no paragraph) into a paragraph.
    fn flush(&mut self) {
        if self.table.is_none() && !self.spans.is_empty() {
            let spans = std::mem::take(&mut self.spans);
            self.push_block(Block::Paragraph(spans));
        }
    }

    fn event(&mut self, event: Event) {
        match event {
            Event::Start(tag) => self.start(tag),
            Event::End(tag) => self.end(tag),
            Event::Text(t) => match self.code.as_mut() {
                Some((_, text)) => text.push_str(&t),
                None => self.push_span(&t, false),
            },
            Event::Code(t) => self.push_span(&t, true),
            // Raw HTML is shown as the text it is, never interpreted.
            Event::Html(t) | Event::InlineHtml(t) => match self.code.as_mut() {
                Some((_, text)) => text.push_str(&t),
                None => self.push_span(&t, false),
            },
            Event::SoftBreak => {
                let sep = if self.keep_lines { "\n" } else { " " };
                self.push_span(sep, false)
            }
            Event::HardBreak => self.push_span("\n", false),
            Event::Rule => {
                self.flush();
                self.push_block(Block::Rule);
            }
            Event::TaskListMarker(done) => {
                if let Some(c) = self.items_checked.last_mut() {
                    *c = Some(done);
                }
            }
            _ => {}
        }
    }

    fn start(&mut self, tag: Tag) {
        match tag {
            Tag::Paragraph => self.flush(),
            Tag::Heading { level, .. } => {
                self.flush();
                self.heading = Some(level as u8);
            }
            Tag::BlockQuote(_) => {
                self.flush();
                self.containers.push(Vec::new());
            }
            Tag::CodeBlock(kind) => {
                self.flush();
                let language = match kind {
                    CodeBlockKind::Fenced(info) => info.to_string(),
                    CodeBlockKind::Indented => String::new(),
                };
                self.code = Some((language, String::new()));
            }
            Tag::HtmlBlock => self.flush(),
            Tag::List(start) => {
                self.flush();
                self.lists.push(ListState {
                    ordered: start.is_some(),
                    start: start.unwrap_or(1),
                    items: Vec::new(),
                });
            }
            Tag::Item => {
                self.flush();
                self.items_checked.push(None);
                self.containers.push(Vec::new());
            }
            Tag::Table(_) => {
                self.flush();
                self.table = Some(TableState {
                    header: Vec::new(),
                    rows: Vec::new(),
                    row: Vec::new(),
                });
            }
            Tag::Strong => self.bold += 1,
            Tag::Emphasis => self.italic += 1,
            Tag::Link { dest_url, .. } => self.links.push(link_target(&dest_url)),
            // Images, strikethrough and the rest: their text stays, plain.
            _ => {}
        }
    }

    fn end(&mut self, tag: TagEnd) {
        match tag {
            TagEnd::Paragraph => self.flush(),
            TagEnd::HtmlBlock => {
                // Trailing newlines of raw HTML lines are not content.
                if let Some(last) = self.spans.last_mut() {
                    last.text.truncate(last.text.trim_end().len());
                }
                self.flush();
            }
            TagEnd::Heading(_) => {
                let spans = std::mem::take(&mut self.spans);
                let level = self.heading.take().unwrap_or(1);
                self.push_block(Block::Heading { level, spans });
            }
            TagEnd::BlockQuote(_) => {
                self.flush();
                if let Some(blocks) = self.containers.pop() {
                    self.push_block(Block::Quote(blocks));
                }
            }
            TagEnd::CodeBlock => {
                if let Some((language, text)) = self.code.take() {
                    self.push_block(Block::CodeBlock { language, text });
                }
            }
            TagEnd::Item => {
                self.flush();
                let checked = self.items_checked.pop().flatten();
                let blocks = self.containers.pop().unwrap_or_default();
                if let Some(list) = self.lists.last_mut() {
                    list.items.push(ListItem { checked, blocks });
                }
            }
            TagEnd::List(_) => {
                if let Some(l) = self.lists.pop() {
                    self.push_block(Block::List {
                        ordered: l.ordered,
                        start: l.start,
                        items: l.items,
                    });
                }
            }
            TagEnd::TableCell => {
                let cell = std::mem::take(&mut self.spans);
                if let Some(t) = self.table.as_mut() {
                    t.row.push(cell);
                }
            }
            TagEnd::TableHead => {
                if let Some(t) = self.table.as_mut() {
                    t.header = std::mem::take(&mut t.row);
                }
            }
            TagEnd::TableRow => {
                if let Some(t) = self.table.as_mut() {
                    let row = std::mem::take(&mut t.row);
                    t.rows.push(row);
                }
            }
            TagEnd::Table => {
                if let Some(t) = self.table.take() {
                    self.push_block(Block::Table {
                        header: t.header,
                        rows: t.rows,
                    });
                }
            }
            TagEnd::Strong => self.bold = self.bold.saturating_sub(1),
            TagEnd::Emphasis => self.italic = self.italic.saturating_sub(1),
            TagEnd::Link => {
                self.links.pop();
            }
            _ => {}
        }
    }

    fn finish(mut self) -> Vec<Block> {
        self.flush();
        while self.containers.len() > 1 {
            let blocks = self.containers.pop().unwrap_or_default();
            self.push_block(Block::Quote(blocks));
        }
        self.containers.pop().unwrap_or_default()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn plain(text: &str) -> Span {
        Span {
            text: text.into(),
            ..Span::default()
        }
    }

    fn para(text: &str) -> Block {
        Block::Paragraph(vec![plain(text)])
    }

    fn text_of(spans: &[Span]) -> String {
        spans.iter().map(|s| s.text.as_str()).collect()
    }

    #[test]
    fn headings_keep_their_level() {
        assert_eq!(
            parse("# One\n\n### Three"),
            vec![
                Block::Heading {
                    level: 1,
                    spans: vec![plain("One")]
                },
                Block::Heading {
                    level: 3,
                    spans: vec![plain("Three")]
                },
            ]
        );
    }

    #[test]
    fn paragraph_with_styled_spans() {
        let blocks = parse("a **b** *c* `d` [e](https://x.io)");
        let Block::Paragraph(spans) = &blocks[0] else {
            panic!("{blocks:?}")
        };
        assert_eq!(spans[0], plain("a "));
        assert!(spans[1].bold && spans[1].text == "b");
        assert!(spans[3].italic && spans[3].text == "c");
        assert!(spans[5].code && spans[5].text == "d");
        assert_eq!(
            spans[7].link,
            Some(LinkTarget::External("https://x.io".into()))
        );
    }

    #[test]
    fn bold_and_italic_nest() {
        let blocks = parse("***both***");
        let Block::Paragraph(spans) = &blocks[0] else {
            panic!()
        };
        assert_eq!(spans.len(), 1);
        assert!(spans[0].bold && spans[0].italic);
    }

    #[test]
    fn links_to_tasks_are_marked() {
        let blocks =
            parse("[a](APP-0001-x.md) [b](../tasks/APP-2.md#top) [c](task:APP-3) [d](/x.md)");
        let Block::Paragraph(spans) = &blocks[0] else {
            panic!()
        };
        let links: Vec<_> = spans.iter().filter_map(|s| s.link.clone()).collect();
        assert_eq!(
            links,
            vec![
                LinkTarget::Task("APP-0001-x".into()),
                LinkTarget::Task("APP-2".into()),
                LinkTarget::Task("APP-3".into()),
                LinkTarget::External("/x.md".into()),
            ]
        );
    }

    #[test]
    fn lists_ordered_and_unordered() {
        let blocks = parse("- a\n- b\n\n3. x\n4. y");
        let Block::List { ordered, items, .. } = &blocks[0] else {
            panic!()
        };
        assert!(!ordered);
        assert_eq!(items.len(), 2);
        assert_eq!(items[0].blocks, vec![para("a")]);
        let Block::List {
            ordered,
            start,
            items,
        } = &blocks[1]
        else {
            panic!()
        };
        assert!(*ordered);
        assert_eq!(*start, 3);
        assert_eq!(items.len(), 2);
    }

    #[test]
    fn nested_lists() {
        let blocks = parse("- a\n  - b\n    - c\n- d");
        let Block::List { items, .. } = &blocks[0] else {
            panic!()
        };
        assert_eq!(items.len(), 2);
        let Block::List { items: inner, .. } = &items[0].blocks[1] else {
            panic!("{:?}", items[0])
        };
        assert_eq!(inner.len(), 1);
        let Block::List { items: deepest, .. } = &inner[0].blocks[1] else {
            panic!()
        };
        assert_eq!(deepest[0].blocks, vec![para("c")]);
    }

    #[test]
    fn task_list_checkboxes() {
        let blocks = parse("- [x] done\n- [ ] open\n- plain");
        let Block::List { items, .. } = &blocks[0] else {
            panic!()
        };
        assert_eq!(items[0].checked, Some(true));
        assert_eq!(items[1].checked, Some(false));
        assert_eq!(items[2].checked, None);
        assert_eq!(items[1].blocks, vec![para("open")]);
    }

    #[test]
    fn code_blocks_fenced_and_indented() {
        assert_eq!(
            parse("```rust\nfn a() {}\n```\n"),
            vec![Block::CodeBlock {
                language: "rust".into(),
                text: "fn a() {}\n".into()
            }]
        );
        assert_eq!(
            parse("    indented\n"),
            vec![Block::CodeBlock {
                language: String::new(),
                text: "indented\n".into()
            }]
        );
    }

    #[test]
    fn quotes_hold_blocks() {
        assert_eq!(
            parse("> one\n>\n> - x"),
            vec![Block::Quote(vec![
                para("one"),
                Block::List {
                    ordered: false,
                    start: 1,
                    items: vec![ListItem {
                        checked: None,
                        blocks: vec![para("x")]
                    }],
                },
            ])]
        );
    }

    #[test]
    fn tables_have_header_and_rows() {
        let blocks = parse("| a | b |\n|---|---|\n| **1** | 2 |\n| 3 | 4 |");
        let Block::Table { header, rows } = &blocks[0] else {
            panic!("{blocks:?}")
        };
        assert_eq!(header, &vec![vec![plain("a")], vec![plain("b")]]);
        assert_eq!(rows.len(), 2);
        assert!(rows[0][0][0].bold);
        assert_eq!(rows[1][1], vec![plain("4")]);
    }

    #[test]
    fn rule_is_a_block() {
        let blocks = parse("a\n\n---\n\nb");
        assert_eq!(blocks, vec![para("a"), Block::Rule, para("b")]);
    }

    #[test]
    fn raw_html_becomes_plain_text() {
        let blocks = parse("a <b>x</b> <script>alert(1)</script>");
        let Block::Paragraph(spans) = &blocks[0] else {
            panic!()
        };
        assert!(spans.iter().all(|s| !s.bold && !s.code && s.link.is_none()));
        assert_eq!(text_of(spans), "a <b>x</b> <script>alert(1)</script>");

        assert_eq!(
            parse("<div onclick=\"x()\">\nhi\n</div>\n"),
            vec![para("<div onclick=\"x()\">\nhi\n</div>")]
        );
    }

    #[test]
    fn unsupported_items_degrade_to_text() {
        let blocks = parse("~~gone~~ ![alt](i.png)");
        let Block::Paragraph(spans) = &blocks[0] else {
            panic!()
        };
        assert_eq!(text_of(spans), "~~gone~~ alt");
    }

    #[test]
    fn task_file_sections_parse() {
        let file =
            "---\nstatus: todo\n---\n\n# T\n\n## Goal\nDo it.\n\n## Acceptance criteria\n- [ ] one\n- [x] two\n";
        let blocks = parse_document(file);
        assert_eq!(blocks.len(), 5);
        assert_eq!(
            blocks[0],
            Block::Heading {
                level: 1,
                spans: vec![plain("T")]
            }
        );
        // Without a closing line the text is not front matter.
        assert!(!parse_document("---\nno end\n").is_empty());
    }

    #[test]
    fn sections_split_at_second_level_headings_and_drop_the_title() {
        let file =
            "---\nstatus: todo\n---\n\n# My title\n\nIntro\n\n## Goal\nDo\nit.\n\n## Log\n- a\n";
        let doc = parse_sections(file, "my title");
        assert_eq!(doc.intro, vec![para("Intro")]);
        assert_eq!(doc.sections.len(), 2);
        assert_eq!(doc.sections[0].title, "Goal");
        assert_eq!(doc.sections[0].blocks, vec![para("Do it.")]);
        assert_eq!(doc.sections[1].title, "Log");
        // A different first heading stays.
        let doc = parse_sections("# Other\n\n## Goal\nx", "Title");
        assert!(matches!(doc.intro[0], Block::Heading { level: 1, .. }));
    }

    #[test]
    fn criteria_lines_become_a_list() {
        let doc = parse_sections("## Acceptance criteria\nOne `x`\nTwo\nThree\n", "T");
        let Block::List { items, .. } = &doc.sections[0].blocks[0] else {
            panic!("{:?}", doc.sections[0])
        };
        assert_eq!(items.len(), 3);
        let Block::Paragraph(first) = &items[0].blocks[0] else {
            panic!()
        };
        assert_eq!(spans_text(first), "One x");
        assert!(first[1].code);
        assert_eq!(items[2].blocks, vec![para("Three")]);
    }

    #[test]
    fn malformed_markdown_does_not_panic() {
        let inputs = [
            "",
            "\n\n",
            "**",
            "[",
            "[a](",
            "](x)",
            "```",
            "```rust\nopen",
            "> > > ",
            "- - - -",
            "| a |\n|--|\n| 1 | 2 | 3 |",
            "|\n|\n",
            "<",
            "<!--",
            "1. \n2.\n   -",
            "- [x",
            "# ",
            "\u{0}\u{feff}",
            "---\n---\n---",
            "[[x]] ![",
            "    \n\t- a\n\t\t- b",
        ];
        for input in inputs {
            let _ = parse_sections(input, "x");
            let _ = parse(input);
            let _ = parse_document(input);
        }
    }
}
