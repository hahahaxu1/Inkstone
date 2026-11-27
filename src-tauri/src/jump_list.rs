#[cfg(windows)]
mod platform {
    use crate::error::{AppError, AppResult};
    use jumplist_win::{JumpList, JumpListCategoryCustom, JumpListCategoryType, JumpListItemLink};
    use std::os::windows::ffi::OsStrExt;
    use std::path::Path;
    use windows::Win32::System::Com::{COINIT_APARTMENTTHREADED, CoInitializeEx};
    use windows::Win32::UI::Shell::{
        SHARD_PATHW, SHAddToRecentDocs, SetCurrentProcessExplicitAppUserModelID,
    };
    use windows::core::w;

    pub fn initialize(executable: &Path) -> AppResult<()> {
        unsafe {
            let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
            SetCurrentProcessExplicitAppUserModelID(w!("com.inkstone.editor"))
                .map_err(|error| AppError::new("jump_list_app_id_failed", error.to_string()))?;
            let mut jump_list = JumpList::new();
            let mut tasks = JumpListCategoryCustom::new(JumpListCategoryType::Task, None);
            tasks.jump_list_category.set_visible(true);
            let executable = executable.to_string_lossy().to_string();
            let mut task = JumpListItemLink::new(
                Some(vec!["--new-window".to_string()]),
                "New Window".to_string(),
                Some(executable.clone()),
                Some(executable.clone()),
                0,
            );
            if let Some(parent) = Path::new(&executable).parent() {
                task.set_working_dir(parent.to_string_lossy().to_string());
            }
            tasks.jump_list_category.items.push(Box::new(task));
            jump_list.add_category(tasks);
            jump_list.add_category(JumpListCategoryCustom::new(
                JumpListCategoryType::Recent,
                None,
            ));
            jump_list.update();
        }
        Ok(())
    }

    pub fn add_recent(path: &Path) {
        let mut wide: Vec<u16> = path.as_os_str().encode_wide().collect();
        wide.push(0);
        unsafe {
            SHAddToRecentDocs(SHARD_PATHW.0 as u32, Some(wide.as_ptr().cast()));
        }
    }

    pub fn clear_history() -> AppResult<()> {
        unsafe {
            jumplist_win::clear_jumplist_history();
        }
        Ok(())
    }
}

#[cfg(windows)]
pub use platform::{add_recent, clear_history, initialize};
