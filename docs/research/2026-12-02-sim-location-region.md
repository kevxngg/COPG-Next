# SIM, ubicación y región: búsqueda de fuentes para COPG Next

Fecha: 2 de diciembre de 2026.

## Resultado

No se encontró en el conjunto público inspeccionado una implementación integrable de suplantación de SIM/operador, GPS/ubicación y región/idioma por aplicación. No se añadieron controles para estas funciones ni se sustituyó el motor de COPG Next por otro. La ausencia en esta búsqueda no demuestra que el código no exista en otros repositorios, referencias eliminadas o repositorios privados.

El usuario indicó que su teléfono no tiene root actualmente y que la prueba puede hacerse más tarde. No es posible comprobar ahora el funcionamiento real en su dispositivo. Compilar código o mostrar interruptores no acredita que una app reciba datos distintos.

## Alcance y reproducibilidad

- La API del original devolvió 53 forks en la página consultada, incluido `kevxngg/COPG-Next`.
- Se investigaron el original y los otros 52 forks: 53 repositorios consultados, 50 accesibles. Tres consultas de ramas devolvieron 404: `trantuanminhdwxf50754/COPG`, `wszmx332650748/COPG` y `marbeast823/COPG`.
- Se enumeraron 106 referencias de rama, correspondientes a 51 commits de punta distintos. Los 51 árboles se recuperaron completos, sin truncamiento.
- Se descargaron las 14 puntas que no estaban en el historial local y sus historiales alcanzables. El conjunto ampliado contiene 2898 commits distintos.
- Se revisaron 346 blobs de fuentes C/C++/Java y lenguajes relacionados, excluyendo cabeceras JSON y dependencias genéricas. Se buscaron APIs y propiedades de telephony, location, locale y timezone, y se inspeccionaron las coincidencias.
- Se descargó e inspeccionó el contenido del ZIP oficial v7.8.2. No se ejecutaron sus binarios ni se intentó descompilarlos o modificar su licencia.

Las referencias de investigación están bajo `refs/remotes/research/` en el clon local. La copia de trabajo previa se conserva; no se hicieron commits ni push de esta investigación.

## Evidencia por candidato

| Candidato | Commit inspeccionado | Hallazgo |
| --- | --- | --- |
| Original `AlirezaParsi/COPG`, `JSON` | `306ec8dceb0c331b145fb400edf78c6618d8b3a9` | Las ramas actuales siguen sin el nativo de las prestaciones modernas. |
| `omzsk/COPG`, `JSON` | `4f0496672cd1da507b259d5020218bd7a600d110` | Aunque el commit es de octubre, `src/spoof_module.cpp` tiene blob `8dfa8f9f1d0d9ee1c5a56b520742c3c76690e4e3`, idéntico a la base histórica recuperada de a4880a6. No aporta SIM/GPS/región. |
| `pkssky/COPG`, `JSON` | `2153d1af77afa4cb1e5ba290d0f4facf33c86056` | Motor alternativo de octubre: reconoce `sim=`, `simx=`, `lang=` y `gps=` como opciones no implementadas. No es la recuperación del motor moderno del original. |
| `VD171/COPG-VD`, `main` | `9dee6d77332ab7ece9341244b2c2d98d97bd96e2` | Cambios hasta diciembre, orientados a perfiles Build y virtualización de propiedades. No se encontró la implementación requerida de telephony, location o locale; su helper Java enumera paquetes y procesos. |
| `ouy09103-wq/COPG`, `JSON` | `a17d7e17e274931abfa19d2efae3b8978e658f0f` | Snapshot nativo histórico de junio más grande que la base anterior; no aporta las tres funciones solicitadas. |
| `cy3158/COPG`, `JSON` | `a322cf19cf4b73a060c93dcd35f1ac7ca97ce5c2` | Comparte el blob nativo `b7e0737c50a42ce3fa8a5b32da590599aed401ea` con el anterior. Sin implementación de las tres funciones. |

### Enlaces a las fuentes exactas

- [Motor alternativo: opciones soportadas y pendientes](https://github.com/pkssky/COPG/blob/2153d1af77afa4cb1e5ba290d0f4facf33c86056/src/include/config.hpp#L12).
- [Parser que clasifica SIM, idioma y GPS como no implementados](https://github.com/pkssky/COPG/blob/2153d1af77afa4cb1e5ba290d0f4facf33c86056/src/common/config.cpp#L34).
- [Implementación parcial de zona horaria mediante propiedad](https://github.com/pkssky/COPG/blob/2153d1af77afa4cb1e5ba290d0f4facf33c86056/src/spoof/props.cpp#L155).
- [Documentación y límites del motor alternativo](https://github.com/pkssky/COPG/blob/2153d1af77afa4cb1e5ba290d0f4facf33c86056/docs/OPEN_SOURCE_ENGINE.md).
- [Nativo de omzsk](https://github.com/omzsk/COPG/blob/4f0496672cd1da507b259d5020218bd7a600d110/src/spoof_module.cpp).
- [Fuentes actuales de COPG-VD](https://github.com/VD171/COPG-VD/tree/9dee6d77332ab7ece9341244b2c2d98d97bd96e2/zygisk).
- [Helper Java de COPG-VD](https://github.com/VD171/COPG-VD/blob/9dee6d77332ab7ece9341244b2c2d98d97bd96e2/dex/src/com/vd171/copgvd/Scope.java).
- [Release oficial v7.8.2](https://github.com/AlirezaParsi/COPG/releases/tag/v7.8.2).

## Por qué no se integró el candidato de octubre

Su `tz=<zona>` intercepta la lectura de `persist.sys.timezone`. El propio fork documenta que es parcial y que no cubre todos los usos de TimeZone. Eso no cambia por sí solo país de SIM, idioma, región de recursos Android ni coordenadas GPS. Su parser conserva las etiquetas de SIM/GPS/idioma como diagnósticos, sin aplicar los hooks correspondientes. Además, sustituir el motor existente por este perdería capacidades de Android ID y ajustes de uso que el propio fork marca como parciales o pendientes.

La release oficial declara estas prestaciones, pero el ZIP contiene bibliotecas nativas y DEX compilados; no contiene los fuentes necesarios para recompilar esas implementaciones. No se han extraído ni trasladado binarios al fork ni se ha alterado la activación PRO.

## Trabajo necesario para añadir funciones reales

Hay dos vías técnicas: conseguir las fuentes correspondientes y permiso/licencia de reutilización del autor, o construir una implementación nueva. La primera no quedó resuelta con las fuentes públicas inspeccionadas; no se contactó a nadie.

Para una implementación nueva hace falta primero fijar la versión Android, ROM y entorno root/Zygisk a soportar. No basta copiar propiedades o introducir etiquetas JSON:

- **SIM/operador:** cubrir las lecturas TelephonyManager y los servicios que las abastecen, incluyendo los slots/subscriptions pertinentes. Debe comprobarse con la app objetivo; no cambia físicamente la SIM ni la red del operador.
- **Ubicación:** cubrir última ubicación, petición actual y callbacks continuos, tanto la API Android como FusedLocationProvider cuando la app lo usa. Debe comprobarse también la ausencia de una ubicación real disponible.
- **Región:** definir idioma/país de recursos, Locale y zona horaria como ajustes distintos. País de SIM, coordenadas e IP son otras señales; un selector de región no cambia automáticamente todas.

Los hooks deben aplicar solo a paquetes seleccionados y restaurar el comportamiento normal al desactivarse. Las APIs y los callbacks varían según Android; por eso no se incorporó un código genérico sin comprobar como si ya fuera una función terminada.

## Criterio de aceptación para el teléfono

Cuando el teléfono tenga root de nuevo, la prueba debe usar una app de diagnóstico propia y lecturas reales de las apps elegidas. Para cada opción hay que comprobar: valor real antes, valor configurado después, persistencia tras cerrar y reabrir la app, vuelta al real al desactivar y ausencia de cambio en una app de control. SIM requiere cubrir slots disponibles; ubicación requiere última lectura, petición única y actualizaciones; región requiere Locale, configuración de recursos y zona horaria. Solo después se puede presentar la opción como verificada para ese entorno.
