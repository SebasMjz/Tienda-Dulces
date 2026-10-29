mod printer_monitor;
use printer_monitor::{get_system_printers, update_monitored_printers, MonitorState};
use std::sync::Arc;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  let monitor_state = Arc::new(MonitorState::new());

  tauri::Builder::default()
    .manage(monitor_state)
    .plugin(tauri_plugin_sql::Builder::default().build())
    .setup(|app| {
      if cfg!(debug_assertions) {
        app.handle().plugin(
          tauri_plugin_log::Builder::default()
            .level(log::LevelFilter::Info)
            .build(),
        )?;
      }
      Ok(())
    })
    .invoke_handler(tauri::generate_handler![
      get_system_printers,
      update_monitored_printers
    ])
    .run(tauri::generate_context!())
    .expect("error while building tauri application");
}
