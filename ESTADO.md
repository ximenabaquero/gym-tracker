# Estado de XIME Gym Tracker

**Fecha:** 22 de diciembre de 2026
**Repositorio:** `ximenabaquero/gym-tracker`
**Rama:** `fix/perdida-de-datos-y-editor`, creada desde `master` (`b926d6f`)
**En GitHub:** los cambios de esta rama van en un pull request hacia `master`.

## En pocas palabras

La app funciona, ya no pierde datos por los 7 errores que encontramos y guarda los entrenamientos en un solo formato, listo para sincronizar. Lo más importante que le falta es guardar los entrenamientos fuera del teléfono: hoy, si se borran los datos del navegador y no hay una copia descargada, se pierde el historial.

## Qué hace hoy

| Pantalla | Qué se puede hacer |
|---|---|
| **Hoy** | Marcar series, anotar peso, repeticiones, RIR (opcional) y notas. Descanso con cuenta atrás, volumen, racha y resumen semanal para compartir. |
| **Biblioteca** (icono 📖) | Ver los ejercicios de hoy y cómo se hacen, o buscar entre 1.324 ejercicios con animación y pasos en español. |
| **Historial** | Lo completado, las notas y la progresión de peso de las últimas 8 semanas, más los récords. El detalle de cada ejercicio llega hasta el principio. |
| **Progreso** | Tres fotos por semana (frente, perfil y espalda) y comparador. Necesita Supabase. |
| **Rutina** | Editar días y ejercicios, elegir la meta semanal, importar y exportar en CSV o Excel, copia de seguridad. |

Se instala como app en el celular, tiene tema claro y oscuro, y trae tres plantillas de rutina: Full Body 3 días, Push / Pull / Legs y Upper / Lower.

## Salud del proyecto

| Comprobación | Resultado |
|---|---|
| Pruebas (`npm test -- --dir src`) | 356 de 356 pasan |
| Lint (`npm run lint`) | 0 errores |
| Build (`npm run build`) | Correcto |
| Vulnerabilidades en lo que usa la app | 0 |
| Vulnerabilidades en herramientas de desarrollo | 18: 2 críticas, 5 altas, 10 moderadas y 1 baja |
| Pruebas automáticas en GitHub | No hay |

## Cómo está construida

- **Tecnología:** React 18 y Vite 6, sin servidor propio. Son unas 9.300 líneas en `src/`, sin contar las pruebas.
- **Entrenamientos y rutina:** un solo documento en el navegador (`localStorage`), con `schemaVersion: 2`. Está explicado en `README.md`.
- **Fotos:** se guardan en Supabase, con acceso por código al correo.
- **Estado y acciones:** `src/context/GymContext.jsx`.
- **Cálculos:** `src/utils/`, con pruebas.
- **Pantallas:** `src/components/`, una carpeta por sección.

`CLAUDE.md` explica cada pieza y las reglas para no romper los datos guardados.

## Qué cambió en esta rama

### Errores corregidos

| # | Error | Cómo queda |
|---|---|---|
| 1 | "Empezar de cero" no dejaba armar la rutina | Cualquier día vacío permite agregar ejercicios. |
| 2 | Un toque marcaba todos los ejercicios | Un toque marca una serie y sigue marcada al recargar. |
| 3 | No había botón de copia de seguridad | Está en **Rutina → Copia de seguridad**. También se puede restaurar desde la bienvenida. |
| 4 | La coma decimal se perdía | `62,5` cuenta como 62,5 kg, también en pesos antiguos. |
| 5 | El entreno podía guardarse en la semana equivocada | La app pasa sola al día y la semana actuales, sin cortar un entreno que cruza la medianoche. |
| 6 | Exportar e importar la rutina la separaba de su historial | Cada ejercicio conserva su identificador o se reconoce por su nombre. |
| 7 | Se perdían cambios sin avisar | Avisa si no se puede guardar y pregunta antes de salir del editor con cambios. |

### Función nueva: guía de hoy

La biblioteca se abre en los ejercicios de hoy. Cada uno muestra la animación, los pasos y las series, y se pasa de uno a otro con "anterior" y "siguiente". Si a un ejercicio le falta la guía, se elige ahí mismo.

### Un solo modelo de sesiones

Antes se guardaba todo dos veces, en dos formatos. Ahora cada entrenamiento es una sesión con lo que tocaba ese día, y no cambia aunque se edite la rutina.

- **Datos anteriores:** se convierten solos al abrir la app. Antes se guarda una copia intacta en el navegador, y lo antiguo solo se borra tras comprobar que lo nuevo se lee igual.
- **Copias de seguridad:** las descargadas con versiones anteriores siguen sirviendo.
- **Meta semanal:** la racha ya no exige 3 días fijos. La meta son los días de la rutina y se cambia en **Rutina**. Las semanas anteriores se quedan como estaban.
- **Espacio y velocidad:** con dos años de datos ocupa menos de la mitad, y anotar un peso cuesta 19 ms de cálculo en vez de 84 en este computador.

### Lo que no se puede recuperar solo

- **Series marcadas por el error 2:** se guardaron sin saber de qué ejercicio eran.
- **Historial separado por el error 6 antes del arreglo:** sigue guardado, pero volver a unirlo necesita un paso aparte.

## Qué mejorar

Ordenado por lo que más aporta dentro de cada grupo.

### Rápidas

| Mejora | Cómo está hoy |
|---|---|
| **Peso sugerido más útil** | Solo mira la semana anterior. Si faltas una semana, desaparece. |
| **Descanso por ejercicio** | Empieza en 90 segundos para todos, con botones de 60, 90 y 120. Los datos ya admiten uno por ejercicio; falta dónde elegirlo. |
| **Pantalla encendida al entrenar** | La app no evita que el celular se bloquee entre series. |
| **Paso de peso configurable** | Los botones suben y bajan 2,5 kg, mucho para mancuernas pequeñas. Los datos ya admiten otro paso; falta dónde elegirlo. |
| **Pruebas automáticas en GitHub** | Se ejecutan a mano, así que un error puede llegar a `master`. |
| **Actualizar herramientas de desarrollo** | Quitaría los avisos de seguridad. No afectan a la app publicada. |

### Medianas

| Mejora | Cómo está hoy |
|---|---|
| **Historial completo** | La vista principal se queda en 8 semanas. |
| **Aviso de fin de descanso con la app en segundo plano** | El sonido y la vibración dependen de que la app siga activa. No hay notificaciones. |
| **Recordar la copia de seguridad** | Hay que acordarse de descargarla. |
| **Peso corporal y medidas** | Solo hay fotos; no se puede anotar el peso ni las medidas. |
| **Superseries** | No se pueden agrupar ejercicios. Los datos ya lo admiten; falta la pantalla. |

### Grandes

| Mejora | Cómo está hoy |
|---|---|
| **Entrenamientos en la nube** | Todo está en un solo navegador. Protegería el historial y permitiría usar varios dispositivos. Supabase ya está integrado para las fotos y los datos ya tienen el formato necesario. |

## Sin comprobar

- **Fotos de progreso:** hacen falta las claves de Supabase en `.env.local`.
- **Uso sin conexión en el celular:** en el computador la app abre y muestra los datos sin servidor.
- **Celular real:** solo se probó con una pantalla simulada de 390 × 844.

## Orden propuesto

1. Revisar y unir el pull request de esta rama.
2. Peso sugerido y descanso por ejercicio, que se notan en cada entreno.
3. Pruebas automáticas en GitHub, antes de los cambios grandes.
4. Entrenamientos en la nube.
