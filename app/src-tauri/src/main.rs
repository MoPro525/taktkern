// Verhindert unter Windows ein zusätzliches Konsolenfenster im Release-Build (Tauri-Vorlage).
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    groovebox_lib::run()
}
