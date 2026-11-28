-- Classement du Coloriage, séparé de celui des modes à bases (`rating`) : les deux jeux ne
-- demandent pas les mêmes qualités, et les bots n'y ont pas la même force (voir
-- back/src/paintBots.bench.ts). Additif et rejouable : la colonne n'est créée qu'une fois.
--
-- Les humains y partent de zéro, comme au classement des bases. Les bots restent à NULL ici :
-- le serveur leur donne au démarrage le classement mesuré pour leur niveau
-- (back/src/botAccounts.ts#calibratePaintRatings), que seul le code connaît.
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS paint_rating integer;
UPDATE accounts SET paint_rating = 0 WHERE paint_rating IS NULL AND role <> 'bot';
ALTER TABLE accounts ALTER COLUMN paint_rating SET DEFAULT 0;

-- Parties classées jouées au Coloriage : les premières sont des parties de PLACEMENT, qui
-- déplacent beaucoup plus le classement (voir back/src/rating.ts#placementBoost).
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS paint_games integer NOT NULL DEFAULT 0;

-- Victoires d'affilée au Coloriage : tant qu'elles s'enchaînent, le joueur rencontre des bots plus
-- forts et ses gains sont multipliés (voir back/src/rating.ts#streakBoost). Une défaite remet à zéro.
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS paint_streak integer NOT NULL DEFAULT 0;
