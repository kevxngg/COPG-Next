# COPG Next ligero: plan de implementación

**Objetivo:** interfaz clara y liviana en Android, listas sin pausas decorativas y contrato coherente con las fuentes recuperadas.
**Arquitectura:** HTML/CSS/JS existentes; superficies opacas, fuentes del sistema, navegación inmediata; listas creadas bajo demanda, consultas compartidas y trabajo en bloques. Nativo histórico con compatibilidad explícita para las opciones que expone esta WebUI.
**Decisión delegada:** el usuario deja diseño e implementación en nuestras manos. Se elige claro predeterminado, verde petróleo, bordes finos, jerarquía tipográfica y movimiento breve solo en hojas y notificaciones. Se conserva elección de tema del usuario.
**Límites:** no afirmar rendimiento en teléfono sin medirlo; no prometer las funciones PRO anunciadas por el upstream.

- [x] Capturar estado inicial y pruebas de regresión de consultas simultáneas, iconos y contrato de perfiles.
- [x] Corregir carga duplicada, reintentos de iconos, render oculto y búsquedas; mantener CRUD, filtros y traducciones.
- [x] Sustituir vidrio por superficies sólidas, quitar decoraciones continuas y transiciones de listas/páginas, conservar hojas y feedback accesible.
- [x] Alinear CPU por modelo, Android ID opt-in/derivación y propiedades avanzadas con pruebas C++ de contrato.
- [x] Actualizar preview, revisar Home/Library/Packages/Settings y editor en móvil y escritorio; compilar ARM64 y documentar límites.

Validación física Android pendiente por ausencia de dispositivo conectado.
