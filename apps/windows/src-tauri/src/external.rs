use std::sync::{
    atomic::{AtomicU32, Ordering},
    Mutex,
};

use serde::Serialize;
use tauri::{AppHandle, State, Url};
use tauri_plugin_opener::OpenerExt;

use crate::net::prepare_external_url;

#[derive(Default)]
pub struct ExternalLinks {
    next_id: AtomicU32,
    pending: Mutex<Option<(u32, Url)>>,
}

#[derive(Serialize)]
pub struct LinkPrompt {
    id: u32,
    origin: String,
}

impl ExternalLinks {
    fn offer(&self, url: Url) -> Result<LinkPrompt, String> {
        let mut pending = self.pending.lock().map_err(|error| error.to_string())?;
        let id = self.next_id.fetch_add(1, Ordering::Relaxed);
        let origin = url.origin().ascii_serialization();
        *pending = Some((id, url));
        Ok(LinkPrompt { id, origin })
    }

    fn take(&self, id: u32) -> Result<Url, String> {
        let mut pending = self.pending.lock().map_err(|error| error.to_string())?;
        match pending.take() {
            Some((expected, url)) if expected == id => Ok(url),
            other => {
                *pending = other;
                Err("Запрос перехода больше не действует".to_string())
            }
        }
    }
}

#[tauri::command]
pub fn animori_open_external(
    app: AppHandle,
    links: State<'_, ExternalLinks>,
    url: String,
    confirm: Option<bool>,
) -> Result<Option<LinkPrompt>, String> {
    let (url, needs_confirmation) = prepare_external_url(&url, confirm.unwrap_or(false))?;
    if needs_confirmation {
        return links.offer(url).map(Some);
    }
    open(&app, &url)?;
    Ok(None)
}

#[tauri::command]
pub fn animori_answer_external(
    app: AppHandle,
    links: State<'_, ExternalLinks>,
    id: u32,
    approved: bool,
) -> Result<(), String> {
    // В ответе окна только номер и выбор. URL уже проверен и хранится здесь.
    let url = links.take(id)?;
    if approved {
        open(&app, &url)?;
    }
    Ok(())
}

fn open(app: &AppHandle, url: &Url) -> Result<(), String> {
    app.opener()
        .open_url(url.as_str(), None::<&str>)
        .map_err(|error| error.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_the_current_request_can_open_its_original_url_once() {
        let links = ExternalLinks::default();
        let older = links
            .offer(Url::parse("https://x.com/first").unwrap())
            .unwrap();
        let url = Url::parse("https://x.com/author").unwrap();
        let current = links.offer(url.clone()).unwrap();

        assert_eq!(current.origin, "https://x.com");
        assert!(links.take(older.id).is_err());
        assert_eq!(links.take(current.id).unwrap(), url);
        assert!(links.take(current.id).is_err());
    }
}
