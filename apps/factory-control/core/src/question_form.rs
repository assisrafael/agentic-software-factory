//! The state of the controls for one pending question: which options are
//! chosen and what answers can be sent. The text typed for a free-text
//! question lives in the app's input fields and is passed in when needed.

use crate::session::{Answer, QuestionItem};

#[derive(Debug, Clone, PartialEq)]
pub struct QuestionForm {
    questions: Vec<QuestionItem>,
    /// Chosen option indexes, per question.
    chosen: Vec<Vec<usize>>,
}

impl QuestionForm {
    pub fn new(questions: &[QuestionItem]) -> Self {
        Self {
            questions: questions.to_vec(),
            chosen: vec![Vec::new(); questions.len()],
        }
    }

    /// A question without options is answered with text.
    pub fn is_free_text(&self, question: usize) -> bool {
        self.questions
            .get(question)
            .is_some_and(|q| q.options.is_empty())
    }

    pub fn is_chosen(&self, question: usize, option: usize) -> bool {
        self.chosen
            .get(question)
            .is_some_and(|c| c.contains(&option))
    }

    /// Chooses or unchooses an option. In a single-choice question the
    /// option replaces the earlier one.
    pub fn toggle(&mut self, question: usize, option: usize) {
        let Some(q) = self.questions.get(question) else {
            return;
        };
        if option >= q.options.len() {
            return;
        }
        let multiple = q.multiple;
        let c = &mut self.chosen[question];
        if multiple {
            match c.iter().position(|&o| o == option) {
                Some(p) => {
                    c.remove(p);
                }
                None => {
                    c.push(option);
                    c.sort_unstable();
                }
            }
        } else {
            *c = vec![option];
        }
    }

    /// The answers to send, one per question. `texts` holds the typed text
    /// of every question (ignored for questions with options). Errs with
    /// a message when a question has no answer yet.
    pub fn answers(&self, texts: &[String]) -> Result<Vec<Answer>, String> {
        let mut out = Vec::new();
        for (i, q) in self.questions.iter().enumerate() {
            if q.options.is_empty() {
                let t = texts.get(i).map(|t| t.trim()).unwrap_or("");
                if t.is_empty() {
                    return Err(format!("Write an answer to: {}", q.question));
                }
                out.push(Answer::One(t.to_string()));
            } else {
                let labels: Vec<String> = self.chosen[i]
                    .iter()
                    .map(|&o| q.options[o].label.clone())
                    .collect();
                match (q.multiple, labels.len()) {
                    (_, 0) => return Err(format!("Choose an answer to: {}", q.question)),
                    (true, _) => out.push(Answer::Many(labels)),
                    (false, _) => out.push(Answer::One(labels[0].clone())),
                }
            }
        }
        Ok(out)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::session::QuestionOption;

    fn q(multiple: bool, labels: &[&str]) -> QuestionItem {
        QuestionItem {
            question: "Q?".into(),
            header: None,
            options: labels
                .iter()
                .map(|l| QuestionOption {
                    label: l.to_string(),
                    description: None,
                })
                .collect(),
            multiple,
        }
    }

    #[test]
    fn single_choice_replaces_and_answers() {
        let mut f = QuestionForm::new(&[q(false, &["a", "b"])]);
        assert!(f.answers(&[String::new()]).is_err());
        f.toggle(0, 0);
        f.toggle(0, 1);
        assert!(!f.is_chosen(0, 0) && f.is_chosen(0, 1));
        assert_eq!(f.answers(&[]), Ok(vec![Answer::One("b".into())]));
    }

    #[test]
    fn multiple_choice_toggles() {
        let mut f = QuestionForm::new(&[q(true, &["a", "b", "c"])]);
        f.toggle(0, 2);
        f.toggle(0, 0);
        assert_eq!(
            f.answers(&[]),
            Ok(vec![Answer::Many(vec!["a".into(), "c".into()])])
        );
        f.toggle(0, 0);
        f.toggle(0, 2);
        assert!(f.answers(&[]).is_err());
    }

    #[test]
    fn free_text_needs_text() {
        let f = QuestionForm::new(&[q(false, &[])]);
        assert!(f.is_free_text(0));
        assert!(f.answers(&["  ".into()]).is_err());
        assert_eq!(
            f.answers(&[" hi ".into()]),
            Ok(vec![Answer::One("hi".into())])
        );
    }

    #[test]
    fn every_question_needs_an_answer() {
        let mut f = QuestionForm::new(&[q(false, &["a"]), q(false, &[])]);
        f.toggle(0, 0);
        assert!(f.answers(&["".into(), "".into()]).is_err());
        assert_eq!(f.answers(&["".into(), "x".into()]).unwrap().len(), 2);
    }
}
