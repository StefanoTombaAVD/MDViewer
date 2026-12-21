fn main() {
    // The icon is embedded in the executable: rebuild when it changes.
    println!("cargo:rerun-if-changed=icons");
    tauri_build::build()
}
