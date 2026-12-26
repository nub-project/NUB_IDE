#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod commands;
mod files;
mod install;
mod recent;
mod search;
mod servers;
mod terminals;
mod watch;

use tauri::{Manager, RunEvent};

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(servers::Servers::default())
        .manage(commands::Watch::default())
        .manage(terminals::Terminals::default())
        .invoke_handler(tauri::generate_handler![
            commands::list_dir,
            commands::list_files,
            commands::start_watching,
            commands::set_watched,
            commands::search_folder,
            commands::replace_in_folder,
            commands::read_file,
            commands::read_bytes,
            commands::write_file,
            commands::resolve_inside,
            commands::create_file,
            commands::create_dir,
            commands::rename,
            commands::move_to_trash,
            commands::pick_folder,
            commands::pick_file,
            commands::pick_zip,
            commands::clear_staging,
            commands::stage_file,
            commands::commit_extension,
            commands::pick_save_path,
            commands::launch_target,
            commands::recent_folders,
            commands::remember_folder,
            commands::forget_folder,
            commands::settings_path,
            commands::find_program,
            commands::start_server,
            commands::send_to_server,
            commands::stop_server,
            commands::list_shells,
            commands::start_terminal,
            commands::write_terminal,
            commands::resize_terminal,
            commands::close_terminal,
        ])
        .build(tauri::generate_context!())
        .expect("error while running tauri application")
        .run(|app, event| {
            if let RunEvent::Exit = event {
                app.state::<servers::Servers>().stop_all();
                app.state::<terminals::Terminals>().close_all();
            }
        });
}
