// URL /exec de la aplicación web de Apps Script una vez implementada.
export const ENDPOINT = "https://script.google.com/macros/s/AKfycbzINvlitLikadWHF2MjH_JHE8bQw7uY0VBrKqhpJbhecqOGQG1R-4GJaa96YZ51HjQneg/exec";

// ID de cliente OAuth (Google Cloud) para el ingreso con Google del panel del encargado (/admin).
// No es secreto: el backend verifica que el token sea para este ID y que el correo esté en la hoja Encargados.
export const ADMIN_CLIENT_ID = "691729049498-agnl2nea3p8190rofus0j6occk39toa0.apps.googleusercontent.com";
