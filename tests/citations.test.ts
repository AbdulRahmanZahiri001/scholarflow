import { test } from 'node:test'
import assert from 'node:assert/strict'
import { formatCitation, parseAuthors, piecesToHtml, piecesToText, type Source } from '../lib/citations'

const article: Source = {
  type: 'article',
  authors: parseAuthors('Jessica S. Grady\nMei Her\nGeena Moreno\nCatherine Perez\nJulie Yelinek'),
  title: 'Emotions in storybooks: A comparison of storybooks that represent ethnic and racial groups in the United States',
  date: '2019',
  container: 'Psychology of Popular Media Culture',
  volume: '8',
  issue: '3',
  pages: '207-217',
  doi: 'https://doi.org/10.1037/ppm0000185',
}

const book: Source = {
  type: 'book',
  authors: parseAuthors('Jackson, Lynne M.'),
  title: 'The psychology of prejudice: From attitudes to social action',
  date: '2019',
  edition: '2nd',
  publisher: 'American Psychological Association',
}

test('reads names written either way, and groups in quotes', () => {
  assert.deepEqual(parseAuthors('Ada Lovelace\nTuring, Alan Mathison\n"World Health Organization"'), [
    { first: 'Ada', last: 'Lovelace' },
    { first: 'Alan Mathison', last: 'Turing' },
    { first: '', last: 'World Health Organization', group: true },
  ])
})

test('APA 7 journal article and book', () => {
  assert.equal(
    piecesToText(formatCitation(article, 'apa')),
    'Grady, J. S., Her, M., Moreno, G., Perez, C., & Yelinek, J. (2019). Emotions in storybooks: A comparison of storybooks that represent ethnic and racial groups in the United States. Psychology of Popular Media Culture, 8(3), 207–217. https://doi.org/10.1037/ppm0000185',
  )
  assert.equal(
    piecesToText(formatCitation(book, 'apa')),
    'Jackson, L. M. (2019). The psychology of prejudice: From attitudes to social action (2nd ed.). American Psychological Association.',
  )
})

test('APA website with a full date', () => {
  const site: Source = {
    type: 'website', authors: parseAuthors('Caroline Bologna'), title: 'Why some people with anxiety love watching horror movies',
    date: '2019-10-31', container: 'HuffPost', url: 'https://www.huffpost.com/entry/anxiety-love-watching-horror-movies',
  }
  assert.equal(
    piecesToText(formatCitation(site, 'apa')),
    'Bologna, C. (2019, October 31). Why some people with anxiety love watching horror movies. HuffPost. https://www.huffpost.com/entry/anxiety-love-watching-horror-movies',
  )
})

test('MLA 9 article and book', () => {
  const mlaArticle: Source = {
    type: 'article', authors: parseAuthors('Naomi S. Baron'),
    title: 'Redefining Reading: The Impact of Digital Communication Media', date: '2013-01',
    container: 'PMLA', volume: '128', issue: '1', pages: '193-200',
  }
  assert.equal(
    piecesToText(formatCitation(mlaArticle, 'mla')),
    'Baron, Naomi S. “Redefining Reading: The Impact of Digital Communication Media.” PMLA, vol. 128, no. 1, Jan. 2013, pp. 193-200.',
  )
  assert.equal(
    piecesToText(formatCitation({ type: 'book', authors: parseAuthors('Toni Morrison'), title: 'Beloved', publisher: 'Vintage', date: '2004' }, 'mla')),
    'Morrison, Toni. Beloved. Vintage, 2004.',
  )
})

test('Chicago article with three authors', () => {
  const source: Source = {
    type: 'article', authors: parseAuthors('Shao-Hsun Keng\nChun-Hung Lin\nPeter F. Orazem'),
    title: 'Expanding College Access in Taiwan, 1978–2014: Effects on Graduate Quality and Income Inequality',
    date: '2017', container: 'Journal of Human Capital', volume: '11', issue: '1', pages: '1-34', doi: '10.1086/690235',
  }
  assert.equal(
    piecesToText(formatCitation(source, 'chicago')),
    'Keng, Shao-Hsun, Chun-Hung Lin, and Peter F. Orazem. “Expanding College Access in Taiwan, 1978–2014: Effects on Graduate Quality and Income Inequality.” Journal of Human Capital 11, no. 1 (2017): 1–34. https://doi.org/10.1086/690235.',
  )
})

test('IEEE article and book', () => {
  const source: Source = {
    type: 'article', authors: parseAuthors('J. U. Duncombe'), title: 'Infrared navigation—Part I: An assessment of feasibility',
    date: '1959-01', container: 'IEEE Trans. Electron Devices', volume: 'ED-11', issue: '1', pages: '34-39', doi: '10.1109/TED.2016.2628402',
  }
  assert.equal(
    piecesToText(formatCitation(source, 'ieee')),
    'J. U. Duncombe, “Infrared navigation—Part I: An assessment of feasibility,” IEEE Trans. Electron Devices, vol. ED-11, no. 1, pp. 34–39, Jan. 1959, doi: 10.1109/TED.2016.2628402.',
  )
  assert.equal(
    piecesToText(formatCitation({ type: 'book', authors: parseAuthors('Berthold Klaus\nPaul Horn'), title: 'Robot Vision', publisher: 'MIT Press', date: '1986' }, 'ieee')),
    'B. Klaus and P. Horn, Robot Vision. MIT Press, 1986.',
  )
})

test('titles are italic in HTML and text is escaped', () => {
  const html = piecesToHtml(formatCitation({ type: 'book', authors: [], title: 'Fish & <Chips>', date: '2020', publisher: 'Press' }, 'apa'))
  assert.equal(html, '<i>Fish &amp; &lt;Chips&gt;.</i> (2020). Press.')
})
