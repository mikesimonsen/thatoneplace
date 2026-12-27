import * as maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'

// Vite's bundling breaks MapLibre's default worker lookup; point at the file explicitly.
maplibregl.setWorkerUrl(workerUrl)

export const MAP_STYLE = 'https://tiles.openfreemap.org/styles/liberty'
export { maplibregl }
