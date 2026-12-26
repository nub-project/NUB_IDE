#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod commands;
mod files;
mod recent;

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            commands::list_dir,
            commands::list_files,
            commands::read_file,
            commands::write_file,
            commands::resolve_inside,
            commands::create_file,
            commands::create_dir,
            commands::rename,
            commands::move_to_trash,
            commands::pick_folder,
            commands::pick_file,
            commands::pick_save_path,
            commands::launch_target,
            commands::recent_folders,
            commands::remember_folder,
            commands::forget_folder,
            commands::settings_path,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
