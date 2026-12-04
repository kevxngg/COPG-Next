# SIM, ubicación y región por aplicación

Requiere Android 12+ (API 31), root, Zygisk compatible y un host WebUI. La compilación de prueba es ARM64. Cada grupo empieza apagado y se aplica únicamente al paquete exacto seleccionado y sus procesos secundarios. Reinicia la aplicación elegida después de guardar o desactivar un perfil.

En Library, pulsa el globo de entorno, introduce el paquete o usa el selector de aplicaciones. También puedes abrir Entorno desde el editor de un paquete. Activa únicamente los grupos que quieras usar y guarda. Un registro con todos los grupos apagados permanece visible para poder editarlo o eliminarlo, sin modificar las lecturas de la aplicación.

- **SIM/operador:** MCC+MNC, nombre e ISO de país en las APIs de telefonía y metadatos de suscripción compatibles. Con todas las ranuras vacías, la opción de SIM virtual presenta una identidad local en la ranura 0. No inserta una tarjeta, no crea servicio de red ni cambia IMSI/ICCID/IMEI. Los metadatos protegidos siguen sujetos a permisos y AppOps.
- **Ubicación Android:** coordenadas, altitud, precisión e intervalo en LocationManager: última ubicación, solicitud actual y actualizaciones compatibles. Respeta permisos, precisión aproximada, AppOps, acceso en segundo plano, proveedores habilitados, cancelación y eliminación de escuchas. No activa la ubicación global. No se certifica Google Play Services Fused Location, posicionamiento por IP ni acceso directo a Binder desde código nativo.
- **Región:** idioma y lista de locales, recursos de la aplicación, lecturas LocaleManager y zona horaria/ZoneId. Se mantiene al recrear la actividad y ante cambios de configuración propios. No cambia el país de una cuenta, la IP, el país de la tienda ni los ajustes globales del teléfono.

Si un contrato del framework no es compatible, el grupo conserva las lecturas originales en vez de instalar una sustitución incompleta. No se garantiza compatibilidad con todas las versiones de Android o implementaciones OEM. El respaldo del módulo anterior debe conservarse.

El runtime está en runtime/java; su compilación reproducible es:

```powershell
python runtime/build.py --sdk <ruta-del-sdk> --jdk <ruta-del-jdk-17> --output build/runtime
node --test tests/*.test.cjs
```

El SDK debe incluir platforms/android-36 y build-tools/36.0.0. El empaquetado incluye classes.dex y sus avisos/licencias. Las referencias y créditos están en runtime/NOTICE.md. El ZIP distribuido comienza con cero aplicaciones seleccionadas.

## Selectores y mapa (0.2.0-test2)

La región selecciona automáticamente su idioma principal y zona horaria predeterminada. Los países multilingües ofrecen sus idiomas y los que tienen varias zonas muestran todas sus zonas; los valores personalizados importados se conservan al abrir. Elegir país/ciudad de ubicación o un operador SIM no activa los otros grupos.

El catálogo local incluye250 países/territorios,237596 localidades GeoNames cities500 y2521 registros de operadores de228 países. GeoNames cities500 incluye localidades de más de500 habitantes y capitales; no cada aldea o dirección del mundo. Operadores históricos/MVNO pueden aparecer: el catálogo es para perfiles, no un registro de disponibilidad de servicio. Datos/créditos en webroot/data/places/NOTICE.md y manifest.json.

El mapa usa Leaflet1.9.4 local y tiles de OpenStreetMap solo al abrirlo. No consulta el GPS real. Tocar/arrastrar el marcador o marcar el centro permite seleccionar cualquier punto; Usar esta ubicación confirma. Cerrar, cancelar o deslizar vuelve al borrador sin cambiar coordenadas. Mapa requiere Internet; países, ciudades, operadores y coordenadas manuales funcionan sin un servicio remoto. No hay descarga masiva de mapas, geocodificador remoto ni API key.

Los catálogos de ciudades se cargan por país con caché compartida, búsqueda por acentos y un máximo de60 resultados visibles. El editor y sus hojas se montan al abrir y se liberan al cerrar. Library conserva paneles y evita reescribir contadores sin cambios; las fotos de teléfonos son miniaturas locales WebP con carga diferida y dimensiones reservadas.

Las imágenes sustituyen el icono de teléfono de cada tarjeta existente. Los títulos usan el nombre comercial, separado de DEVICE/MODEL; editar el nombre visible conserva el codename nativo. Los valores importados y los perfiles del usuario no se migran automáticamente. Fotos/fuentes en webroot/images/phones/SOURCES.md; los derechos de imágenes corresponden a sus propietarios originales.

User correction: show the complete phone image with object-fit:contain; no half-phone crops, even if the source includes the screen/front. Rear views are preferred at source selection only.
