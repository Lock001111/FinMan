fn main() {
    tauri_build::try_build(
        tauri_build::Attributes::new().app_manifest(
            tauri_build::AppManifest::new().commands(&[
                "get_desktop_info",
                "get_autostart_enabled",
                "set_autostart_enabled",
                "get_minimize_to_tray",
                "set_minimize_to_tray",
                "set_window_theme",
                "check_github_release",
                "download_and_install_update",
                "open_installer_folder",
                "restart_desktop_as_admin",
                "send_desktop_notification",
                "open_external_url",
                "open_tray_popup",
                "close_current_window",
                "notify_main_data_changed",
                "show_main_window",
            ]),
        ),
    )
    .expect("failed to run tauri-build");
}
