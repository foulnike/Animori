//! Проверка и установка средствами Tauri. Окно получает метаданные и ход скачивания.

use std::time::{Duration, Instant};

use serde::Serialize;
use tauri::{async_runtime::Mutex, ipc::Channel, AppHandle, State};
use tauri_plugin_updater::{Update, UpdaterExt};

#[derive(Default)]
enum CheckResult {
    #[default]
    Unchecked,
    Checked(Option<Box<Update>>),
}

#[derive(Default)]
pub struct DesktopUpdater(Mutex<CheckResult>);

#[derive(Serialize)]
pub struct UpdateOffer {
    version: String,
    notes: Option<String>,
}

#[derive(Serialize)]
#[serde(tag = "state", rename_all = "camelCase")]
pub enum UpdateProgress {
    Downloading { received: u64, total: Option<u64> },
    Preparing,
}

#[tauri::command]
pub async fn animori_check_update(
    app: AppHandle,
    state: State<'_, DesktopUpdater>,
) -> Result<Option<UpdateOffer>, String> {
    let mut result = state.0.lock().await;
    if matches!(*result, CheckResult::Unchecked) {
        let update = app
            .updater()
            .map_err(|error| error.to_string())?
            .check()
            .await
            .map_err(|error| error.to_string())?;
        if let Some(update) = &update {
            log::info!(
                "Доступна версия {} (установлена {})",
                update.version,
                update.current_version
            );
        }
        *result = CheckResult::Checked(update.map(Box::new));
    }

    match &*result {
        CheckResult::Checked(Some(update)) => Ok(Some(UpdateOffer {
            version: update.version.clone(),
            notes: update.body.clone(),
        })),
        _ => Ok(None),
    }
}

#[tauri::command]
pub async fn animori_install_update(
    app: AppHandle,
    state: State<'_, DesktopUpdater>,
    version: String,
    progress: Channel<UpdateProgress>,
) -> Result<(), String> {
    let result = state
        .0
        .try_lock()
        .map_err(|_| "Операция обновления уже выполняется".to_string())?;
    let CheckResult::Checked(Some(update)) = &*result else {
        return Err("Обновление недоступно".to_string());
    };
    if update.version != version {
        return Err("Предложенная версия изменилась".to_string());
    }

    let mut received = 0u64;
    let mut next_report = Instant::now();
    // Rust хранит результат проверки вместе с URL и подписью; окно не передаёт их при установке.
    update
        .download_and_install(
            |chunk, total| {
                if chunk == 0 {
                    return;
                }
                received += chunk as u64;
                let now = Instant::now();
                if now >= next_report {
                    next_report = now + Duration::from_millis(100);
                    let _ = progress.send(UpdateProgress::Downloading { received, total });
                }
            },
            || {
                let _ = progress.send(UpdateProgress::Preparing);
            },
        )
        .await
        .map_err(|error| {
            log::error!("Установка обновления {version} не удалась: {error}");
            error.to_string()
        })?;

    log::info!("Версия {version} установлена, перезапуск");
    app.restart();
}
