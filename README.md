# 🍩 Dulzzi - Sistema de Punto de Venta (POS)

Sistema de Punto de Venta (POS) de escritorio nativo, diseñado especialmente para dulcerías, confiterías y tiendas de golosinas. Desarrollado con **Tauri v2**, **React 18**, **TypeScript**, **Tailwind CSS** y motor de base de datos **SQLite local**.

---

## 🚀 Características Principales

- **Icono e Identidad de Marca**: Identidad Dulzzi con icono de dona para instaladores, ejecutables de escritorio y ventana de la app.
- **Moneda Local (Bolivia)**: Soporte completo de transacciones en **Bolivianos (Bs)**, cálculo de cambio y arqueo de caja con desglose de billetes y monedas bolivianas (Bs 200, 100, 50, 20, 10, 5, 2, 1 y centavos).
- **Almacenamiento SQLite Nativo**: Base de datos SQLite local persistente (`dulzzi.db`) mediante `@tauri-apps/plugin-sql` para total autonomía sin depender de internet.
- **Modo Dual**: Funciona en modo escritorio nativo (Tauri con SQLite) y cuenta con fallback en memoria/localStorage para pruebas rápidas en navegador web.
- **Gestión de Roles**: Permisos para Administrador, Supervisor y Cajero.
- **Módulos Integrados**: Terminal de venta (POS), Inventario, Historial de Ventas, Arqueo/Cierre de caja, Reportes estadísticos, Administración de Usuarios y Ajustes del local (incluyendo QR para pagos móviles).

---

## 📋 Requisitos Previos

Antes de comenzar, asegúrate de tener instalado en tu sistema:

1. **Node.js** (versión 18 o superior)
   - Verifica con: `node -v`
2. **Gestor de paquetes**: `pnpm` (recomendado) o `npm`
   - Si usas pnpm: `npm install -g pnpm`
3. **Rust & Cargo**:
   - Descárgalo e instálalo desde [rustup.rs](https://rustup.rs/).
   - Verifica con: `rustc --version` y `cargo --version`.
4. **Herramientas de compilación de C++ (Windows)**:
   - Visual Studio C++ Build Tools (o Visual Studio Community con la carga de trabajo *"Desarrollo para el escritorio con C++"*).
   - WebView2 (incluido por defecto en Windows 10/11).

---

## 📦 Instalación

Clona el repositorio y entra a la carpeta del proyecto:

```bash
cd Tienda-Dulces
```

Instala las dependencias del proyecto:

```bash
# Con pnpm (recomendado):
pnpm install

# O con npm:
npm install
```

---

## 💻 Ejecución en Desarrollo

### 1. Iniciar la aplicación de Escritorio completa (Tauri + SQLite)

Este comando compila el backend de Rust, levanta el frontend en Vite con Hot Reload y abre la ventana nativa de **Dulzzi**:

```bash
# Con pnpm:
pnpm run tauri:dev

# O con npm:
npm run tauri:dev
```

> **Nota**: La primera vez que ejecutas este comando, Cargo descargará y compilará las dependencias de Rust (puede tomar un par de minutos). Las ejecuciones posteriores serán casi instantáneas.

### 2. Iniciar solo el Frontend en el Navegador Web (Modo Web)

Si deseas hacer cambios rápidos de interfaz gráfica sin compilar Rust:

```bash
# Con pnpm:
pnpm run dev

# O con npm:
npm run dev
```

Abre en tu navegador: [http://localhost:5173](http://localhost:5173)

---

## 🛠️ Compilación para Producción (Build)

### 1. Generar el Instalador y Ejecutable de Escritorio (.exe / .msi)

Para compilar el frontend y generar el paquete distribuible de **Dulzzi** para Windows:

```bash
# Con pnpm:
pnpm run tauri:build

# O con npm:
npm run tauri:build
```

Una vez finalizado el proceso de compilación, encontrarás los instaladores y el ejecutable en:

```
src-tauri/target/release/
├── dulzzi.exe                                   # Ejecutable directo
└── bundle/
    ├── msi/Dulzzi_0.1.0_x64_es-US.msi           # Instalador MSI de Windows
    └── nsis/Dulzzi_0.1.0_x64-setup.exe          # Instalador NSIS
```

### 2. Compilar solo el Frontend (Vite)

Si solo necesitas validar o generar los archivos estáticos HTML/CSS/JS:

```bash
# Con pnpm:
pnpm run build

# O con npm:
npm run build
```

Los archivos generados se guardarán en la carpeta `dist/`.

---

## 🔑 Credenciales por Defecto

Al inicializar la base de datos por primera vez, se genera automáticamente el usuario administrador inicial:

| Campo | Valor |
|---|---|
| **Usuario** | `admin` |
| **Contraseña** | `admin123` |
| **Rol** | `Administrador` |
| **Sucursal** | Sucursal Cochabamba - Tiquipaya |

> Puedes agregar más cajeros y supervisores desde el módulo de **Usuarios** una vez iniciada la sesión.

---

## 🍩 Icono de la Aplicación

El icono del sistema está configurado a partir de:
- `src/imgs/Dona.png`

Todos los tamaños de iconos para el bundle de Tauri se generaron en la carpeta `src-tauri/icons/`:
- `icon.ico` (Icono para Windows y barra de tareas)
- `icon.png` / `128x128.png` / `32x32.png`
- `Square*Logo.png` / `StoreLogo.png` (Iconos para empaquetado de aplicaciones de Windows)
- `icon.icns` (Para macOS)

Para regenerar los iconos en cualquier momento:

```bash
npx tauri icon ./src/imgs/Dona.png --fit contain
```

---

## 📁 Estructura del Proyecto

```
Tienda-Dulces/
├── src/
│   ├── assets/              # Estilos globales y recursos
│   ├── components/          # Componentes React (POS, Inventario, Arqueo, Usuarios, etc.)
│   ├── constants/           # Constantes y denominaciones de moneda boliviana
│   ├── data/                # Datos iniciales y mocks
│   ├── imgs/                # Imágenes de marca (Dona.png)
│   ├── services/            # Servicios de persistencia SQLite y lógica de negocio
│   │   ├── db.ts            # Inicialización de SQLite (dulzzi.db)
│   │   ├── productService.ts
│   │   ├── salesService.ts
│   │   ├── shiftService.ts
│   │   ├── userService.ts
│   │   └── settingsService.ts
│   ├── types/               # Definiciones de TypeScript
│   ├── utils/               # Formateo de moneda (formatBs) e impresión
│   ├── App.tsx              # Componente principal
│   └── main.tsx             # Punto de entrada React
├── src-tauri/
│   ├── Cargo.toml           # Configuración del paquete Rust (dulzzi)
│   ├── tauri.conf.json      # Configuración de Tauri (identificador, ventana, iconos)
│   ├── icons/               # Iconos generados a partir de Dona.png
│   └── src/
│       ├── main.rs          # Entrada del ejecutable
│       └── lib.rs           # Configuración de plugins (SQL, Logging)
├── package.json             # Scripts y dependencias frontend
└── vite.config.ts           # Configuración de Vite
```

---

## ❓ Preguntas Frecuentes y Solución de Problemas

### 1. `error: could not find 'cargo' in PATH`
Asegúrate de haber instalado Rust desde [rustup.rs](https://rustup.rs/) y haber reiniciado tu terminal o PowerShell.

### 2. Error con `Microsoft Visual C++ Build Tools`
Tauri en Windows requiere el compilador MSVC de Microsoft. Puedes descargarlo e instalarlo con:
```bash
winget install Microsoft.VisualStudio.2022.BuildTools --override "--passive --add Microsoft.VisualStudio.Workload.VCTools"
```

### 3. ¿Dónde se guarda la base de datos SQLite en ejecución?
La base de datos `dulzzi.db` se almacena localmente en la carpeta de datos de usuario de la aplicación en Windows (`%APPDATA%/com.dulzzi.app/dulzzi.db`).
