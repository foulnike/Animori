// Выгрузка списка файлом, который человек найдёт руками; отдельно от files.rs — склад снимка и выгрузка для человека, разные права.
// Диалог выбора папки в Rust (см. Cargo.toml про dialog): разметке ровно четыре умения; путь из настроек — отсюда строгие проверки ниже.

use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};

use base64::engine::general_purpose::STANDARD as BASE64;
use base64::Engine as _;
use tauri::{AppHandle, WebviewWindow};
use tauri_plugin_dialog::DialogExt;

/// Потолок записи в байтах. Тот же, что у files.rs: выгрузка списка на десять тысяч записей весит около мегабайта, восемь закрывают живые случаи с запасом.
const MAX_BYTES: usize = 8 * 1024 * 1024;

/// Потолок трека. Тема в ogg тянет от двух до десяти мегабайт, полная версия песни — до сорока; шестьдесят четыре закрывают их все и по-прежнему ловят случай.
const MAX_TRACK_BYTES: usize = 64 * 1024 * 1024;
const MAX_REPORT_BYTES: usize = 64 * 1024 * 1024;

/// Разрешённое окончание имени. Выгрузка у нас одна — список в XML, и проверка расширения не даёт превратить команду в способ положить рядом что угодно.
const ALLOWED_SUFFIX: &str = ".xml";

/// Расширения трека. Список закрытый по той же причине, что и у выгрузки: запись в чужую папку не должна уметь класть туда исполняемый файл.
const ALLOWED_TRACK_SUFFIXES: [&str; 6] = [".ogg", ".oga", ".opus", ".mp3", ".m4a", ".webm"];

/// Проверяет, что пришло именно имя файла, а не путь: сравнение с Path::file_name ловит разделители, «..» и имя диска.
fn check_shape(name: &str) -> Result<(), String> {
    if name.is_empty() || name.len() > 200 {
        return Err(format!("Имя файла не годится: {name}"));
    }

    if Path::new(name).file_name().and_then(|part| part.to_str()) != Some(name) {
        return Err(format!("Имя файла не разрешено: {name}"));
    }

    Ok(())
}

/// Имя файла выгрузки: общая проверка вида плюс единственное расширение.
fn check_name(name: &str) -> Result<(), String> {
    if !name.to_ascii_lowercase().ends_with(ALLOWED_SUFFIX) {
        return Err(format!("Выгрузка бывает только {ALLOWED_SUFFIX}: {name}"));
    }

    check_shape(name)
}

/// Имя файла трека: общая проверка вида плюс расширение из закрытого списка.
fn check_track_name(name: &str) -> Result<(), String> {
    let lowered = name.to_ascii_lowercase();

    if !ALLOWED_TRACK_SUFFIXES
        .iter()
        .any(|suffix| lowered.ends_with(suffix))
    {
        return Err(format!("Такое расширение трека не разрешено: {name}"));
    }

    check_shape(name)
}

/// Проверяет папку. Только существующий полный путь, и никакого создания: files.rs свой служебный каталог создаёт сам, а здесь папку выбирал человек.
fn check_dir(dir: &str) -> Result<PathBuf, String> {
    let path = PathBuf::from(dir);

    if !path.is_absolute() {
        return Err(format!("Путь папки не полный: {dir}"));
    }

    if !path.is_dir() {
        return Err(format!("Папка не найдена: {dir}"));
    }

    Ok(path)
}

/// Спрашивает папку родным окном; None — человек закрыл окно выбора (отмена не ошибка). Ответ ждём через канал на отдельном потоке: blocking_pick_folder запрещён на главном; родитель указан, иначе окно всплывёт ЗА приложением.
async fn ask_folder(
    app: AppHandle,
    window: WebviewWindow,
    title: &'static str,
) -> Result<Option<String>, String> {
    let (tx, rx) = std::sync::mpsc::channel();

    app.dialog()
        .file()
        .set_parent(&window)
        .set_title(title)
        .pick_folder(move |picked| {
            // Отправка не дойдёт, если ждущая сторона уже ушла: это не беда.
            let _ = tx.send(picked);
        });

    // Ожидание уводится с потока среды: обратный вызов придёт неизвестно когда, а человек вправе смотреть на окно выбора сколько ему угодно.
    let picked = tauri::async_runtime::spawn_blocking(move || rx.recv().ok().flatten())
        .await
        .map_err(|e| format!("Выбор папки не завершился: {e}"))?;

    let Some(found) = picked else {
        return Ok(None);
    };

    let path = found
        .into_path()
        .map_err(|e| format!("Папку не разобрать: {e}"))?;

    Ok(Some(path.to_string_lossy().into_owned()))
}

/// Папка под выгрузки списка: спрашивается один раз и живёт в настройках.
#[tauri::command]
pub async fn animori_export_pick_dir(
    app: AppHandle,
    window: WebviewWindow,
) -> Result<Option<String>, String> {
    ask_folder(app, window, "Куда сохранять выгрузки AniMori").await
}

#[tauri::command]
pub async fn animori_stats_export_save(
    app: AppHandle,
    window: WebviewWindow,
    name: String,
    bytes: String,
    tier_list: Option<bool>,
) -> Result<bool, String> {
    let title = if tier_list.unwrap_or(false) {
        "Сохранить тир-лист"
    } else {
        "Сохранить статистику"
    };
    check_shape(&name)?;
    let (label, extension, marker): (&str, &str, &[u8]) =
        match Path::new(&name).extension().and_then(|part| part.to_str()) {
            Some("png") => ("Изображение PNG", "png", b"\x89PNG\r\n\x1a\n"),
            Some("pdf") => ("Документ PDF", "pdf", b"%PDF-"),
            Some("html") => ("Документ HTML", "html", b"<!doctype html>"),
            _ => return Err("Неизвестный формат отчёта".into()),
        };
    if bytes.len() > MAX_REPORT_BYTES.div_ceil(3) * 4 {
        return Err("Файл отчёта превышает 64 МБ".into());
    }

    let body = tauri::async_runtime::spawn_blocking(move || {
        let body = BASE64
            .decode(bytes.as_bytes())
            .map_err(|error| format!("Не удалось прочитать отчёт: {error}"))?;
        if body.len() > MAX_REPORT_BYTES {
            return Err("Файл отчёта превышает 64 МБ".to_string());
        }
        if !body.starts_with(marker) {
            return Err("Содержимое файла не соответствует формату отчёта".into());
        }
        Ok(body)
    })
    .await
    .map_err(|error| error.to_string())??;

    let (tx, rx) = std::sync::mpsc::channel();
    app.dialog()
        .file()
        .set_parent(&window)
        .set_title(title)
        .set_file_name(name)
        .add_filter(label, &[extension])
        .save_file(move |picked| {
            let _ = tx.send(picked);
        });

    tauri::async_runtime::spawn_blocking(move || {
        let Some(picked) = rx.recv().map_err(|error| error.to_string())? else {
            return Ok(false);
        };
        let path = picked.into_path().map_err(|error| error.to_string())?;
        if !path
            .extension()
            .and_then(|part| part.to_str())
            .is_some_and(|part| part.eq_ignore_ascii_case(extension))
        {
            return Err(format!("Файлу нужно расширение .{extension}"));
        }
        write_report(&path, &body)
            .map_err(|error| format!("Не удалось сохранить отчёт: {error}"))?;
        Ok(true)
    })
    .await
    .map_err(|error| error.to_string())?
}

fn write_report(path: &Path, body: &[u8]) -> std::io::Result<()> {
    let mut random = [0; 8];
    getrandom::fill(&mut random).map_err(|error| std::io::Error::other(error.to_string()))?;
    let temp = path.with_file_name(format!(".animori-{:016x}.part", u64::from_ne_bytes(random)));
    let mut file = fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&temp)?;
    let written = file.write_all(body).and_then(|()| file.sync_all());
    drop(file);
    let result = written.and_then(|()| fs::rename(&temp, path));
    if result.is_err() {
        let _ = fs::remove_file(&temp);
    }
    result
}

/// Папка под трек: спрашивается на КАЖДОЕ скачивание и нигде не запоминается.
#[tauri::command]
pub async fn animori_track_pick_dir(
    app: AppHandle,
    window: WebviewWindow,
) -> Result<Option<String>, String> {
    ask_folder(app, window, "Куда сохранить трек").await
}

/// Пишет выгрузку в выбранную папку и возвращает полный путь (настройки показывают его человеку). Сначала во временный соседний файл, потом переименованием: гибель процесса на середине не оставит обрезанный список.
#[tauri::command]
pub async fn animori_export_write(
    dir: String,
    name: String,
    text: String,
) -> Result<String, String> {
    if text.len() > MAX_BYTES {
        return Err(format!("Выгрузка слишком большая: {} байт", text.len()));
    }

    check_name(&name)?;

    tauri::async_runtime::spawn_blocking(move || {
        let path = check_dir(&dir)?.join(&name);
        let temp = path.with_extension("xml.tmp");

        fs::write(&temp, text.as_bytes()).map_err(|e| format!("Не записать файл: {e}"))?;
        fs::rename(&temp, &path).map_err(|e| format!("Не заменить файл: {e}"))?;

        Ok(path.to_string_lossy().into_owned())
    })
    .await
    .map_err(|e| format!("Запись выгрузки не завершилась: {e}"))?
}

/// Пишет трек в выбранную папку и возвращает полный путь: карточка показывает его человеку. Имя параметра одно слово намеренно (Tauri переводит camelCase); раскодировка на рабочем потоке; временный файл .part — оборванная песня не попадёт в фонотеку.
#[tauri::command]
pub async fn animori_track_write(
    dir: String,
    name: String,
    bytes: String,
) -> Result<String, String> {
    check_track_name(&name)?;

    tauri::async_runtime::spawn_blocking(move || {
        let body = BASE64
            .decode(bytes.as_bytes())
            .map_err(|e| format!("Тело трека не разобрать: {e}"))?;

        if body.len() > MAX_TRACK_BYTES {
            return Err(format!("Трек слишком большой: {} байт", body.len()));
        }

        if body.is_empty() {
            return Err("Тело трека пустое".to_string());
        }

        let path = check_dir(&dir)?.join(&name);
        let temp = path.with_extension("part");

        fs::write(&temp, &body).map_err(|e| format!("Не записать файл: {e}"))?;
        fs::rename(&temp, &path).map_err(|e| format!("Не заменить файл: {e}"))?;

        Ok(path.to_string_lossy().into_owned())
    })
    .await
    .map_err(|e| format!("Запись трека не завершилась: {e}"))?
}

#[cfg(test)]
mod tests {
    use super::{check_dir, check_name, check_shape, check_track_name};

    #[test]
    fn shape_rejects_empty_and_oversize() {
        assert!(check_shape("").is_err());
        assert!(check_shape(&"x".repeat(201)).is_err());
        assert!(check_shape(&"x".repeat(200)).is_ok());
    }

    #[test]
    fn shape_rejects_paths_not_names() {
        // «..», «.» и «каталог/имя» — не имя файла: file_name не равен строке целиком.
        assert!(check_shape("..").is_err());
        assert!(check_shape(".").is_err());
        assert!(check_shape("dir/file.xml").is_err());
        assert!(check_shape("список.xml").is_ok());
    }

    #[test]
    fn export_name_needs_xml_suffix() {
        assert!(check_name("list.xml").is_ok());
        assert!(check_name("LIST.XML").is_ok());
        assert!(check_name("list.txt").is_err());
        // Суффикс в середине не считается: конец имени — это конец.
        assert!(check_name("list.xml.tmp").is_err());
        // Суффикс не спасает, если в имени путь.
        assert!(check_name("dir/list.xml").is_err());
    }

    #[test]
    fn track_name_needs_known_audio_suffix() {
        assert!(check_track_name("theme.ogg").is_ok());
        assert!(check_track_name("theme.MP3").is_ok());
        assert!(check_track_name("theme.exe").is_err());
        assert!(check_track_name("theme").is_err());
        assert!(check_track_name("dir/theme.ogg").is_err());
    }

    #[test]
    fn dir_must_exist_and_be_absolute() {
        assert!(check_dir("relative/dir").is_err());
        assert!(check_dir("/нет/такого/каталога-animori").is_err());

        let tmp = std::env::temp_dir();
        let found = check_dir(tmp.to_str().expect("путь временного каталога"))
            .expect("существующий каталог проходит");
        assert_eq!(found, tmp);
    }
}
