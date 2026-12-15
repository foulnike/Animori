interface GenreDesign {
  art: string
  color: string
  font: string
  weight?: number
  italic?: boolean
  lettering?: 'uppercase'
  tracking?: string
}

export const FALLBACK_GENRE: GenreDesign = {
  art: 'fallback',
  color: '#b3baff',
  font: "'Segoe UI', sans-serif",
}

export const GENRE_DESIGNS: Readonly<Record<string, GenreDesign>> = {
  Action: {
    art: 'action',
    color: '#dca381',
    font: "Impact, 'Arial Narrow', sans-serif",
    weight: 400,
    lettering: 'uppercase',
    tracking: '0.105em',
  },
  Adventure: {
    art: 'adventure',
    color: '#7dddac',
    font: "'Palatino Linotype', Georgia, serif",
  },
  Comedy: {
    art: 'comedy',
    color: '#ffda80',
    font: "'Comic Sans MS', 'Trebuchet MS', sans-serif",
  },
  Drama: {
    art: 'drama',
    color: '#c49efb',
    font: 'Georgia, serif',
    italic: true,
  },
  Ecchi: {
    art: 'ecchi',
    color: '#f69ccb',
    font: "'Segoe UI', sans-serif",
    italic: true,
  },
  Fantasy: {
    art: 'fantasy',
    color: '#a5b0ff',
    font: "'Bookman Old Style', 'Palatino Linotype', serif",
  },
  Hentai: {
    art: 'hentai',
    color: '#e78492',
    font: 'Arial, sans-serif',
  },
  Horror: {
    art: 'horror',
    color: '#aa9cc3',
    font: "'Times New Roman', serif",
    lettering: 'uppercase',
    tracking: '0.09em',
  },
  'Mahou Shoujo': {
    art: 'mahou-shoujo',
    color: '#ffa6db',
    font: "'Segoe Print', 'Segoe UI', sans-serif",
  },
  Mecha: {
    art: 'mecha',
    color: '#bda3fa',
    font: "'Bahnschrift', 'Segoe UI', sans-serif",
    lettering: 'uppercase',
    tracking: '0.14em',
  },
  Music: {
    art: 'music',
    color: '#aa9aff',
    font: "'Trebuchet MS', 'Segoe UI', sans-serif",
    italic: true,
  },
  Mystery: {
    art: 'mystery',
    color: '#e6bf8c',
    font: 'Cambria, Georgia, serif',
  },
  Psychological: {
    art: 'psychological',
    color: '#74cdce',
    font: 'Consolas, monospace',
    weight: 400,
  },
  Romance: {
    art: 'romance',
    color: '#ff9eb0',
    font: "'Monotype Corsiva', 'Palatino Linotype', serif",
    weight: 400,
  },
  'Sci-Fi': {
    art: 'sci-fi',
    color: '#83c9ff',
    font: "'Lucida Console', Consolas, monospace",
    weight: 400,
    tracking: '0.025em',
  },
  'Slice of Life': {
    art: 'slice-of-life',
    color: '#b1d58a',
    font: "Calibri, 'Segoe UI', sans-serif",
  },
  Sports: {
    art: 'sports',
    color: '#83d7ed',
    font: "'Arial Narrow', Arial, sans-serif",
    italic: true,
    lettering: 'uppercase',
    tracking: '0.075em',
  },
  Supernatural: {
    art: 'supernatural',
    color: '#baabf6',
    font: 'Constantia, Georgia, serif',
    italic: true,
  },
  Thriller: {
    art: 'thriller',
    color: '#ee9f68',
    font: "Tahoma, 'Segoe UI', sans-serif",
    lettering: 'uppercase',
    tracking: '0.065em',
  },
}
