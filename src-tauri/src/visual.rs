use serde_json::Value;
use tauri::Manager;
pub fn validate(value:&Value)->Result<(),String>{
 if !value.is_object()||value.to_string().len()>32768{return Err("Configuração visual inválida.".into())}
 for(key,min,max)in [("scale",0.8,1.5)]{if value.get(key).is_some_and(|v|v.as_f64().is_none_or(|n|!n.is_finite()||n<min||n>max)){return Err("Escala inválida.".into())}}
 for(key,allowed)in [("layout",&["left","right","top","bottom","titlebar"][..]),("skin",&["modern","classic98"][..]),("icons",&["normal","solid"][..]),("scrollbar",&["default","thin","rounded","accent","glow","hidden"][..])]{if value.get(key).is_some_and(|v|v.as_str().is_none_or(|s|!allowed.contains(&s))){return Err(format!("Preferência visual inválida: {key}"))}}
 Ok(())
}
#[tauri::command]
pub fn set_visual_brand(window:tauri::WebviewWindow,classic:bool,pixels:Option<Vec<u8>>)->Result<(),String>{
 let app=window.app_handle();
 let icon=if let Some(data)=pixels {
   if data.len()!=32*32*4 {return Err("Tamanho de ícone inválido".into());}
   tauri::image::Image::new_owned(data,32,32)
 } else if classic{tauri::image::Image::new_owned(include_bytes!("../icons/classic98.rgba").to_vec(),32,32)}else{app.default_window_icon().cloned().ok_or("Ícone indisponível")?};
 window.set_icon(icon.clone()).map_err(|e|e.to_string())?;
 if window.label()=="main"{if let Some(tray)=app.tray_by_id("sftranslator-tray"){tray.set_icon(Some(icon)).map_err(|e|e.to_string())?;}}
 Ok(())
}
#[cfg(test)] mod tests{use super::*;#[test]fn rejects_bad_visual_settings(){assert!(validate(&serde_json::json!({"scale":1.1,"layout":"top"})).is_ok());assert!(validate(&serde_json::json!({"scale":8})).is_err());assert!(validate(&serde_json::json!({"layout":"bad"})).is_err());}}
