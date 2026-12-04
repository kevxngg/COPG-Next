# Selectores de entorno COPG Next

User direction: elegir región sin escribir idioma/códigos; idioma sigue la región. País/ciudad y punto en OpenStreetMap para ubicación, estilo mate existente, sin tirones. SIM añade país/operador sugerido con MCC/MNC; edición manual sigue disponible. Usuario delegó las decisiones de implementación.

Implementer choice: catálogos locales particionados por país para idiomas, zonas, ciudades y operadores; lista buscable acotada en pantalla. No descargar miles de filas en la carga inicial. Región selecciona automáticamente su idioma principal y zona predeterminada; ofrece idiomas y zonas válidos de ese país. Mantener valores importados aunque no estén en catálogo. Los grupos permanecen independientes y apagados por defecto.

Mapa: Leaflet1.9.4 local cargado solo al pulsar mapa, tiles OpenStreetMap solicitados únicamente visibles, controles propios con tokens existentes y atribución visible. Selección táctil/arrastre de pin más botón explícito Usar ubicación; cancelar no altera coordenadas. Destruir mapa al cerrar, cancelar cargas/búsquedas obsoletas. Nunca leer GPS real ni pedir permisos de ubicación. Coordenadas manuales disponibles sin Internet.

Ciudades: GeoNames cities500 por país, búsqueda local con acentos normalizados, resultados limitados. Catálogo incluye localidades >500 habitantes y capitales, no promete cada calle o aldea del mundo; el mapa permite cualquier punto. Sin geocodificador remoto/autocomplete ni claves API. Red solo para tiles al abrir mapa; aviso claro antes de abrir. Catálogo estático reproducible, licencias/créditos incluidos.

SIM: catálogo MCC/MNC con nombre/país, conserva ceros iniciales, filtra entradas incompatibles con validación del motor; manual para nombres ausentes. No cambia tarjeta/radio/identificadores reales.

Validación: tests de datos, idioma por región, zonas, ceros iniciales, límites/búsqueda y caché; UI real 320/392px, teclado, errores, cancelación mapa, punto confirmado/guardado/recuperado, sin red antes de abrir mapa, navegación Library/Packages con listas grandes; guardar solo diagnóstico, luego restaurar configuración exacta y quitar diagnósticos. Mantener motor nativo/Dex, copia original y perfiles del usuario intactos.

## User steering: phone cards

User explicitly clarified after a live ADB screenshot: replace the existing green phone icon in each Library device card with the corresponding real phone photograph, preferably rear; do not put the pictures inside the location/region selectors or move the cards. Correct internal-code titles to market names. Implemented as local small WebP images, CSS complete-image fitting, no native field mutation. Existing NAME is the display label; DEVICE remains the hardware codename when editing a name. Sources/ownership credited per asset.

## Performance finding

Android invalidation trace identified unconditional replacement of counter text nodes outside contained panels. Render now changes counter text only when count differs, verified red/green. Editor itself is ephemeral; opening/closing it before 40 Library tab switches still passes0layout/0longtasks/max3.4ms JS handler on current phone with74 read-only fixture packages. Native host gfxinfo is not used to claim universal zero dropped frames.

User correction: show the complete phone image with object-fit:contain; no half-phone crops, even if the source includes the screen/front. Rear views are preferred at source selection only.
