/** Remplace frontend/src/krakie/assets.ts dans le composant : images fixes embarquées, aucun fichier demandé au site hôte. */
import posters from 'qgi:krakie'

export const loadManifest = async (): Promise<Record<string, number[]>> => ({})
export const posterUrl = (pose: string): string => posters[pose] ?? posters.accueil
export const frameUrl = (pose: string): string => posterUrl(pose)
