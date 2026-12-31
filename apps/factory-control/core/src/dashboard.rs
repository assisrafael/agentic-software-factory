//! View model of the dashboard page: turns the server's snapshot into the
//! plain lists and numbers the page shows. No UI code, so it is tested here.

use crate::models::{Counts, Dashboard};
use serde::Deserialize;

/// Where an item on the dashboard leads.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Link {
    Task(String),
    Project(String),
}

#[derive(Debug, Clone, PartialEq)]
pub struct StatusCount {
    pub status: &'static str,
    pub count: u64,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RunningAgent {
    pub task: String,
    pub project: String,
    pub stage: String,
    pub link: Link,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AttentionLine {
    pub text: String,
    pub action: String,
    pub link: Option<Link>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct HeldPrLine {
    pub task: String,
    pub pr: String,
    pub ci: String,
    pub why: String,
    pub link: Link,
}

#[derive(Debug, Clone, PartialEq)]
pub struct ProjectSpend {
    pub project: String,
    pub usd: f64,
    pub max_usd: Option<f64>,
    pub link: Link,
}

#[derive(Debug, Clone, PartialEq, Deserialize)]
pub struct WeekPoint {
    pub week: String,
    #[serde(default)]
    pub done: f64,
    #[serde(default)]
    pub merged: f64,
    #[serde(default)]
    pub usd: f64,
    #[serde(default, rename = "firstPassRate")]
    pub first_pass_rate: f64,
}

#[derive(Debug, Clone, PartialEq)]
pub struct DashboardView {
    /// Nothing to show: no tasks, no projects.
    pub empty: bool,
    pub dispatcher: String,
    pub counts: Vec<StatusCount>,
    pub running: Vec<RunningAgent>,
    pub attention: Vec<AttentionLine>,
    pub held_prs: Vec<HeldPrLine>,
    pub spend_total: f64,
    pub spend: Vec<ProjectSpend>,
    pub weekly: Vec<WeekPoint>,
}

fn n(v: f64) -> u64 {
    if v.is_finite() && v > 0.0 {
        v as u64
    } else {
        0
    }
}

fn count_rows(c: &Counts) -> Vec<StatusCount> {
    [
        ("todo", c.todo),
        ("doing", c.doing),
        ("review", c.review),
        ("blocked", c.blocked),
        ("done", c.done),
        ("cancelled", c.cancelled),
    ]
    .into_iter()
    .map(|(status, v)| StatusCount {
        status,
        count: n(v),
    })
    .collect()
}

/// Formats dollars, e.g. `$12.50`.
pub fn money(usd: f64) -> String {
    format!("${usd:.2}")
}

impl DashboardView {
    pub fn from_dashboard(d: &Dashboard) -> Self {
        let dispatcher = if !d.running {
            "stopped"
        } else if d.paused {
            "paused"
        } else {
            "running"
        }
        .to_string();
        let running = d
            .rows
            .iter()
            .filter(|r| r.status == "doing")
            .map(|r| RunningAgent {
                task: r.name.clone(),
                project: r.project.clone(),
                stage: if r.stage.is_empty() {
                    r.phase.clone()
                } else {
                    r.stage.clone()
                },
                link: Link::Task(r.name.clone()),
            })
            .collect();
        let attention = d
            .attention_items
            .iter()
            .map(|a| AttentionLine {
                text: a.text.clone(),
                action: a.action.clone(),
                link: match (a.kind.as_str(), a.target.is_empty()) {
                    ("task", false) => Some(Link::Task(a.target.clone())),
                    ("project", false) => Some(Link::Project(a.target.clone())),
                    _ => None,
                },
            })
            .collect();
        let held_prs = d
            .held_prs
            .iter()
            .map(|h| HeldPrLine {
                task: h.task.clone(),
                pr: h.pr.clone(),
                ci: h.ci.clone(),
                why: h.why.clone(),
                link: Link::Task(h.task.clone()),
            })
            .collect();
        let spend: Vec<ProjectSpend> = d
            .projects
            .iter()
            .map(|p| ProjectSpend {
                project: p.id.clone(),
                usd: p.cost.usd,
                max_usd: p.cost.max_usd,
                link: Link::Project(p.id.clone()),
            })
            .collect();
        let weekly = d
            .weekly
            .get("weeks")
            .and_then(|w| serde_json::from_value::<Vec<WeekPoint>>(w.clone()).ok())
            .unwrap_or_default();
        Self {
            empty: d.counts.total <= 0.0 && d.projects.is_empty() && d.rows.is_empty(),
            dispatcher,
            counts: count_rows(&d.counts),
            running,
            attention,
            held_prs,
            spend_total: spend.iter().map(|s| s.usd).sum(),
            spend,
            weekly,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn counts(v: f64) -> serde_json::Value {
        json!({"total": v, "doing": 1, "review": 0, "blocked": 2, "todo": 3, "done": 4, "cancelled": 0})
    }

    fn snapshot(extra: serde_json::Value) -> Dashboard {
        let mut v = json!({
            "at": 1, "usageLimits": [], "usageHold": "", "box": null, "running": true,
            "paused": false, "heartbeatAge": 1, "maxAgents": "1", "builders": 0, "reviewers": 0,
            "agents": {"total": 0}, "counts": counts(0.0), "projects": [], "rows": [],
            "heldPrs": [], "weekly": {}, "attention": [], "attentionItems": [],
            "notes": [], "logTail": [], "totals": ""
        });
        for (k, val) in extra.as_object().unwrap() {
            v[k] = val.clone();
        }
        serde_json::from_value(v).unwrap()
    }

    fn row(name: &str, status: &str) -> serde_json::Value {
        json!({"name": name, "project": "P", "status": status, "phase": "building", "stage": "",
            "assignee": "agent", "rank": 0, "conflict": "", "humanMerge": "", "verdict": "",
            "merge": "", "overlap": "", "unmet": "", "last": "", "blockedReason": "", "info": "",
            "stats": "", "workSeconds": 0, "review": {"mustFix": 0, "nits": 0, "rounds": []},
            "records": []})
    }

    #[test]
    fn empty_factory_is_flagged() {
        let v = DashboardView::from_dashboard(&snapshot(json!({})));
        assert!(v.empty);
        assert!(v.running.is_empty() && v.attention.is_empty() && v.held_prs.is_empty());
        assert_eq!(v.spend_total, 0.0);
        assert!(v.weekly.is_empty());
    }

    #[test]
    fn counts_come_in_status_order() {
        let v = DashboardView::from_dashboard(&snapshot(json!({"counts": counts(10.0)})));
        assert!(!v.empty);
        let got: Vec<_> = v.counts.iter().map(|c| (c.status, c.count)).collect();
        assert_eq!(
            got,
            [
                ("todo", 3),
                ("doing", 1),
                ("review", 0),
                ("blocked", 2),
                ("done", 4),
                ("cancelled", 0)
            ]
        );
    }

    #[test]
    fn running_agents_are_the_doing_rows() {
        let rows = json!([row("P-1", "doing"), row("P-2", "todo")]);
        let v = DashboardView::from_dashboard(&snapshot(json!({"rows": rows})));
        assert_eq!(v.running.len(), 1);
        assert_eq!(v.running[0].task, "P-1");
        assert_eq!(v.running[0].stage, "building");
        assert_eq!(v.running[0].link, Link::Task("P-1".into()));
    }

    #[test]
    fn attention_items_link_to_task_or_project() {
        let items = json!([
            {"text": "a", "action": "retry", "kind": "task", "target": "P-1", "pr": ""},
            {"text": "b", "action": "", "kind": "project", "target": "P", "pr": ""},
            {"text": "c", "action": "", "kind": "", "target": "", "pr": ""}
        ]);
        let v = DashboardView::from_dashboard(&snapshot(json!({"attentionItems": items})));
        assert_eq!(v.attention[0].link, Some(Link::Task("P-1".into())));
        assert_eq!(v.attention[1].link, Some(Link::Project("P".into())));
        assert_eq!(v.attention[2].link, None);
    }

    #[test]
    fn held_prs_and_spend_and_weekly() {
        let held = json!([{"task": "P-1", "project": "P", "pr": "#5", "ci": "red", "verdict": "",
            "why": "ci", "paths": "", "queued": false}]);
        let cost = |usd: f64| {
            json!({"usd": usd, "maxUsd": null, "tokens": 0, "maxTokens": null,
            "remaining": null, "share": null, "perDay": []})
        };
        let proj = |id: &str, usd: f64| {
            json!({"id": id, "name": id, "status": "active",
            "priority": "p", "planning": "", "counts": counts(1.0), "workSeconds": 0,
            "goal": "", "milestones": "", "cost": cost(usd)})
        };
        let weekly = json!({"weeks": [{"week": "2026-12-07", "done": 2, "merged": 1, "usd": 3.5,
            "firstPass": 1, "firstPassRate": 0.5}]});
        let v = DashboardView::from_dashboard(&snapshot(json!({
            "heldPrs": held, "projects": [proj("A", 1.25), proj("B", 2.0)], "weekly": weekly
        })));
        assert_eq!(v.held_prs[0].pr, "#5");
        assert_eq!(v.spend.len(), 2);
        assert!((v.spend_total - 3.25).abs() < 1e-9);
        assert_eq!(v.weekly[0].week, "2026-12-07");
        assert_eq!(v.weekly[0].first_pass_rate, 0.5);
        assert_eq!(money(v.spend_total), "$3.25");
    }

    #[test]
    fn dispatcher_state() {
        let v = DashboardView::from_dashboard(&snapshot(json!({"paused": true})));
        assert_eq!(v.dispatcher, "paused");
        let v = DashboardView::from_dashboard(&snapshot(json!({"running": false})));
        assert_eq!(v.dispatcher, "stopped");
    }
}
