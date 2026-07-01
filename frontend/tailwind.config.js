/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        meva: {
          ink: '#0E1F2B',      // bleu nuit profond
          deep: '#13344A',     // bleu WFP foncé
          ocean: '#1C5C7A',    // bleu intermédiaire
          sky: '#4D9DBF',      // bleu clair accent
          sand: '#E8DCC8',     // beige sahélien
          terra: '#C8693C',    // terre cuite (accent chaud)
          mist: '#F6F4EF',     // fond clair
          line: '#D8D2C4'      // lignes/bordures
        }
      },
      fontFamily: {
        display: ['"Fraunces"', 'serif'],
        body: ['"Inter"', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'monospace']
      }
    }
  },
  plugins: []
}
