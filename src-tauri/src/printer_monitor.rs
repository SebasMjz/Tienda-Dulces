use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::{AppHandle, Emitter};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SystemPrinter {
    pub name: String,
    pub is_default: bool,
    pub is_online: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CapturedPrintJob {
    pub job_id: u32,
    pub printer_name: String,
    pub document_name: String,
    pub pages: u32,
    pub is_color: bool,
    pub paper_size: String,
}

#[cfg(windows)]
mod win_spooler {
    use super::*;
    use windows::core::PCWSTR;
    use windows::Win32::Foundation::HANDLE;
    use windows::Win32::Graphics::Printing::*;

    pub fn list_system_printers() -> Vec<SystemPrinter> {
        let mut printers = Vec::new();
        let flags = PRINTER_ENUM_LOCAL | PRINTER_ENUM_CONNECTIONS;
        let mut bytes_needed: u32 = 0;
        let mut count: u32 = 0;

        unsafe {
            let _ = EnumPrintersW(
                flags,
                PCWSTR::null(),
                2,
                None,
                &mut bytes_needed,
                &mut count,
            );

            if bytes_needed == 0 {
                return printers;
            }

            let mut buffer = vec![0u8; bytes_needed as usize];
            let success = EnumPrintersW(
                flags,
                PCWSTR::null(),
                2,
                Some(&mut buffer),
                &mut bytes_needed,
                &mut count,
            );

            if success.is_ok() {
                let p_info = buffer.as_ptr() as *const PRINTER_INFO_2W;
                for i in 0..count as isize {
                    let info = *p_info.offset(i);
                    let printer_name = if !info.pPrinterName.is_null() {
                        info.pPrinterName.to_string().unwrap_or_default()
                    } else {
                        String::new()
                    };

                    if !printer_name.is_empty() {
                        let is_default = (info.Attributes & PRINTER_ATTRIBUTE_DEFAULT) != 0;
                        let is_work_offline = (info.Attributes & PRINTER_ATTRIBUTE_WORK_OFFLINE) != 0;
                        printers.push(SystemPrinter {
                            name: printer_name,
                            is_default,
                            is_online: !is_work_offline,
                        });
                    }
                }
            }
        }
        printers
    }

    pub fn inspect_printer_jobs(
        printer_name: &str,
        seen_jobs: &mut HashSet<u32>,
    ) -> Vec<CapturedPrintJob> {
        let mut captured = Vec::new();
        let wide_name: Vec<u16> = printer_name.encode_utf16().chain(std::iter::once(0)).collect();
        let mut h_printer = HANDLE::default();

        unsafe {
            if OpenPrinterW(PCWSTR(wide_name.as_ptr()), &mut h_printer, None).is_err() {
                return captured;
            }

            let mut bytes_needed: u32 = 0;
            let mut count: u32 = 0;

            let _ = EnumJobsW(
                h_printer,
                0,
                100,
                2,
                None,
                &mut bytes_needed,
                &mut count,
            );

            if bytes_needed > 0 {
                let mut buffer = vec![0u8; bytes_needed as usize];
                if EnumJobsW(
                    h_printer,
                    0,
                    100,
                    2,
                    Some(&mut buffer),
                    &mut bytes_needed,
                    &mut count,
                )
                .is_ok()
                {
                    let p_jobs = buffer.as_ptr() as *const JOB_INFO_2W;
                    for i in 0..count as isize {
                        let job = *p_jobs.offset(i);
                        let job_id = job.JobId;

                        // Si ya lo procesamos, saltarlo
                        if seen_jobs.contains(&job_id) {
                            continue;
                        }

                        // Verificar si está en un estado listo o ya procesándose/imprimiendo
                        let total_pages = if job.TotalPages > 0 {
                            job.TotalPages
                        } else if job.PagesPrinted > 0 {
                            job.PagesPrinted
                        } else {
                            1
                        };

                        let doc_name = if !job.pDocument.is_null() {
                            job.pDocument.to_string().unwrap_or_else(|_| "Documento".into())
                        } else {
                            "Documento".into()
                        };

                        let mut is_color = false;
                        let mut paper_size = "Carta".to_string();

                        if !job.pDevMode.is_null() {
                            let dev_mode = *job.pDevMode;
                            // dmColor: 1 = DMCOLOR_MONOCHROME, 2 = DMCOLOR_COLOR
                            if dev_mode.dmColor.0 == 2 {
                                is_color = true;
                            }

                            let raw_paper = dev_mode.Anonymous1.Anonymous1.dmPaperSize;
                            paper_size = match raw_paper {
                                1 => "Carta".to_string(), // DMPAPER_LETTER
                                5 => "Oficio".to_string(), // DMPAPER_LEGAL
                                9 => "A4".to_string(),     // DMPAPER_A4
                                3 | 8 => "Doble Carta".to_string(), // DMPAPER_TABLOID / DMPAPER_A3
                                _ => "Carta".to_string(),
                            };
                        }

                        seen_jobs.insert(job_id);
                        captured.push(CapturedPrintJob {
                            job_id,
                            printer_name: printer_name.to_string(),
                            document_name: doc_name,
                            pages: total_pages,
                            is_color,
                            paper_size,
                        });
                    }
                }
            }

            let _ = ClosePrinter(h_printer);
        }

        captured
    }
}

#[cfg(not(windows))]
mod win_spooler {
    use super::*;

    pub fn list_system_printers() -> Vec<SystemPrinter> {
        vec![
            SystemPrinter {
                name: "Impresora Virtual de Prueba".into(),
                is_default: true,
                is_online: true,
            }
        ]
    }

    pub fn inspect_printer_jobs(
        _printer_name: &str,
        _seen_jobs: &mut HashSet<u32>,
    ) -> Vec<CapturedPrintJob> {
        Vec::new()
    }
}

pub struct MonitorState {
    pub monitored_printers: Mutex<HashSet<String>>,
    pub is_running: Mutex<bool>,
}

impl MonitorState {
    pub fn new() -> Self {
        Self {
            monitored_printers: Mutex::new(HashSet::new()),
            is_running: Mutex::new(false),
        }
    }
}

#[tauri::command]
pub fn get_system_printers() -> Result<Vec<SystemPrinter>, String> {
    Ok(win_spooler::list_system_printers())
}

#[tauri::command]
pub fn update_monitored_printers(
    printers: Vec<String>,
    app_handle: AppHandle,
    state: tauri::State<'_, Arc<MonitorState>>,
) -> Result<(), String> {
    let mut monitored = state.monitored_printers.lock().map_err(|e| e.to_string())?;
    monitored.clear();
    for p in printers {
        monitored.insert(p);
    }

    let mut is_running = state.is_running.lock().map_err(|e| e.to_string())?;
    if !*is_running && !monitored.is_empty() {
        *is_running = true;
        let state_clone = Arc::clone(&state);
        std::thread::spawn(move || {
            let mut seen_jobs = HashSet::new();
            loop {
                std::thread::sleep(Duration::from_millis(1500));

                let target_printers: Vec<String> = {
                    if let Ok(guard) = state_clone.monitored_printers.lock() {
                        guard.iter().cloned().collect()
                    } else {
                        Vec::new()
                    }
                };

                if target_printers.is_empty() {
                    // Si no hay impresoras activas monitoreadas, pausar ciclo brevemente
                    continue;
                }

                for printer in target_printers {
                    let new_jobs = win_spooler::inspect_printer_jobs(&printer, &mut seen_jobs);
                    for job in new_jobs {
                        log::info!("Trabajo de impresión detectado: {:?}", job);
                        let _ = app_handle.emit("print-job-captured", job);
                    }
                }

                // Limpieza periódica de seen_jobs para no acumular memoria indefinida
                if seen_jobs.len() > 2000 {
                    seen_jobs.clear();
                }
            }
        });
    }

    Ok(())
}
