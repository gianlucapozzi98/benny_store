// Le sezioni della collezione. Un file a parte, senza immagini, perché lo usano anche
// la pagina /gestione e le sue API.
//
// tipo 'arte': opere della galleria (vanno anche nella sala d'ingresso e nel manifesto).
// tipo 'negozio': articoli del negozio (solo collezione e pagina propria, con testi da negozio).

export const categorie = {
  pop: { nome: 'Pop art', breve: 'Pop', tipo: 'arte' },
  grafiche: { nome: 'Grafiche e stampe', breve: 'Grafica', tipo: 'arte' },
  materico: { nome: 'Astratto e materico', breve: 'Materico', tipo: 'arte' },
  classico: { nome: 'Classico e figurativo', breve: 'Classico', tipo: 'arte' },
  oggettistica: { nome: 'Oggettistica', breve: 'Oggetti', tipo: 'negozio' },
  abbigliamento: { nome: 'Abbigliamento', breve: 'Abbigliamento', tipo: 'negozio' },
} as const satisfies Record<string, { nome: string; breve: string; tipo: 'arte' | 'negozio' }>;

export type Categoria = keyof typeof categorie;

export const CATEGORIE = Object.keys(categorie) as Categoria[];

export const eArte = (c: Categoria) => categorie[c].tipo === 'arte';
