# COPG Next test2: fluidez con 74 paquetes

Prueba real del 2 de diciembre de 2026 en el Redmi Note 14 Pro, Android 16, KernelSU y Zygisk Next.

## Cambios aplicados

La WebUI conserva dos superficies de desplazamiento independientes. Cambiar entre Dispositivos y Paquetes reutiliza su maquetación, conserva la posición y evita reconstruir las listas. Se quitó la reducción de tamaño al pulsar las pestañas. Las tarjetas dejan de alternar su cálculo automático de visibilidad en cada cambio.

La pestaña oculta queda fuera del lector de pantalla y del orden de teclado. Se conserva el orden de foco original al volver. Esto evita cambiar propiedades heredadas que obligaban a recalcular el estilo de todos los controles en Android WebView. Las pruebas cubren también controles añadidos por lotes y controles de filtro creados al iniciar.

La mejora ya está aplicada al teléfono como **0.1.0-test2**. No se reemplazó el motor nativo ni se reinició Android.

## Prueba con la lista original

Se cargaron en memoria de la página los **74 paquetes y 31 perfiles** de la copia original. Se bloquearon las operaciones de guardado y modificación de esa sesión. La lista se usó únicamente para probar dibujo, búsqueda, filtros y desplazamiento: no se importó al archivo que lee el motor.

Se compararon 40 cambios mediante pulsaciones nativas de Android por tanda, con los mismos datos y el mismo gestor. La tanda anterior reprodujo en memoria la maquetación y el manejador previos; la tanda posterior usó los archivos corregidos instalados. Ambas se midieron sin grabación de pantalla y sin captura de traza. Las trazas pesadas se utilizaron por separado para investigar la causa.

| Medición | Antes | Corregido |
|---|---:|---:|
| Fotogramas fuera de plazo | 76/160 (47.5 %) | 4/80 (5.0 %) |
| Tiempo de fotograma, mediana | 22 ms | 14 ms |
| Tiempo de fotograma, percentil 95 | 31 ms | 16 ms |
| Tiempo de fotograma, percentil 99 | 34 ms | 28 ms |
| Maquetaciones durante los cambios | 780 | 0 |
| Tareas de página de 50 ms o más | 0 | 0 |

El número total de fotogramas cambia porque se eliminó el efecto de pulsación que dibujaba fotogramas adicionales. Son mediciones del contenedor KernelSU/WebView, no una garantía de cero tirones en cualquier carga. La mejora es clara; la tanda final todavía registró cuatro fotogramas fuera de plazo.

Pasaron las 14 comprobaciones funcionales: lista completa y orden original, último paquete accesible, conservación de filas y posición, búsqueda, los cuatro filtros, desplazamiento con gesto nativo, recepción de pulsaciones en el panel activo, foco de teclado y cero apps seleccionadas para el motor. También pasaron las 10 pruebas automatizadas del repositorio. La revisión de código no dejó incidencias pendientes.

## Estado final y archivos

- Se retiró la lista de prueba al cerrar el gestor. COPG Next quedó abierto en Biblioteca con su configuración real: **cero paquetes seleccionados**, incluidas las listas de CPU.
- El archivo de configuración conserva exactamente su hash anterior. La biblioteca nativa sigue siendo la misma que ya se comprobó para CPU, Build y Android ID.
- Se restauró el ajuste de depuración de KernelSU y se cerró el puerto temporal de diagnóstico.
- La copia completa del original permanece intacta y se verificó de nuevo su hash y lectura.
- `COPG-Next-v0.1.0-test2-arm64-v8a.zip` incluye la mejora y también está en Descargas del teléfono. Arranca sin aplicaciones seleccionadas.
- `COPG-Next-74-paquetes-prueba.png` documenta la lista temporal en pantalla; sus etiquetas de CPU/perfil representan datos de la prueba, no suplantación activada en las apps.

SHA-256 del ZIP: `d988bc97bfd7d19690cd4072ac2ab77e02bb056d82b01b3e6caa5001e096fbae`.
