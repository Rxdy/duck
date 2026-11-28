/**
 * Les équipes des parties perso, chacune son nom et sa couleur (theme.ts#PLAYER_COLORS, même
 * indice) : Alpha est rouge, Beta cyan, Charlie ambre, Delta verte...
 */
export const TEAM_NAMES = ["Alpha", "Beta", "Charlie", "Delta", "Echo", "Foxtrot", "Golf", "Hotel"];

/**
 * Le format d'une partie à partir de la taille de chaque équipe : « Chacun pour soi », « 2v2 »,
 * « 2v2v2v2 », « 1v4 »... Dans l'ordre des équipes (Alpha d'abord).
 */
export function teamFormat(sizes: readonly number[]): string {
  if (sizes.every((size) => size <= 1)) return "Chacun pour soi";
  return sizes.join("v");
}
