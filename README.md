# Launchpad Air

Launchpad de escritorio para hacer boombap tocando en el aire: la webcam sigue tus manos
y cada pellizco (pulgar + índice) dispara un sonido.

- Cuadrícula de 4 a 16 pads, en dos bancos
- Carga tus propios mp3 (botón o arrastrando sobre un pad)
- Secuenciador de 2 compases con grabación, swing, filtro y ruido de vinilo
- Funciona sin internet

## Instalar

Necesitas [Node.js](https://nodejs.org) y una webcam.

```
npm install
npm start
```

Para crear el ejecutable de Windows (queda en `dist/`):

```
npm run dist
```

## Cómo se toca

- **Activar cámara** y muestra las manos.
- **Pellizco:** junta pulgar e índice sobre un pad; suelta y vuelve a juntar para repetir.
- **Golpe** (opcional, en "Tocar con"): baja el dedo sobre el pad.
- **Botones** (Play, Rec, Banco): pellizco.
- **Perillas:** pellizca y sube o baja la mano.
- Sin cámara: ratón, o teclas `1234` `QWER` `ASDF` `ZXCV`. `Espacio` para play/stop.

Los sonidos que cargas se guardan en tu PC. El patrón del secuenciador no se guarda al cerrar.

## Estructura

```
main.js        ventana de la app (Electron)
src/           interfaz, audio y detección de manos
scripts/       prepara el detector de manos (MediaPipe)
```
