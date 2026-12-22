<!-- <QgiSearch endpoint="/sparql" /> : monte QGI, le démonte avec le composant.
     Indiquer à Vue que <qgi-view> est un élément personnalisé : compilerOptions.isCustomElement = (tag) => tag === 'qgi-view'
     (utile seulement si un gabarit écrit la balise). -->
<script setup>
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { mountQgi } from 'qgi'

const props = defineProps({ endpoint: { type: String, required: true }, lang: { type: String, default: 'fr' } })
const host = ref(null)
let box = null
let mounted = null

function start() {
  stop()
  // un conteneur neuf par montage : le retirer démonte QGI, même si l'initialisation n'est pas finie
  box = document.createElement('div')
  host.value.append(box)
  mounted = mountQgi(box, { endpoint: props.endpoint, lang: props.lang })
  // en cas d'échec, le composant affiche lui-même la cause et un bouton « Réessayer »
  mounted.catch((error) => console.error(error))
}

function stop() {
  box?.remove()
  mounted?.then((qgi) => qgi.destroy(), () => {})
  box = mounted = null
}

onMounted(start)
onBeforeUnmount(stop)
watch(() => [props.endpoint, props.lang], start)
</script>

<template>
  <div ref="host"></div>
</template>
