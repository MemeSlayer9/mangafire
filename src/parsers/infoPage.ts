import createHttpError, { type HttpError } from 'http-errors';
import { client } from '../utils/axios';
import { AxiosError } from 'axios';
import { load } from 'cheerio';
import { type Element } from 'domhandler';
import { type ScrapedManga, type MangaDetails, type RelatedManga } from '../types/parsers/index';
import { request, gql } from 'graphql-request';

const ANILIST_API = 'https://graphql.anilist.co';

// GraphQL query to search manga on AniList
const SEARCH_MANGA_QUERY = gql`
  query ($search: String) {
    Media(search: $search, type: MANGA) {
      id
      title {
        romaji
        english
        native
      }
      description
      coverImage {
        large
        extraLarge
      }
      bannerImage
      genres
      tags {
        name
      }
      averageScore
      popularity
      status
      chapters
      volumes
      startDate {
        year
        month
        day
      }
      endDate {
        year
        month
        day
      }
      synonyms
      siteUrl
    }
  }
`;

// Function to search AniList
async function searchAniList(mangaTitle: string) {
  try {
    const data = await request(ANILIST_API, SEARCH_MANGA_QUERY, {
      search: mangaTitle
    });
    return data.Media;
  } catch (error) {
    console.error('Error fetching from AniList:', error);
    return null;
  }
}

async function scrapeMangaInfo(id: string): Promise<ScrapedManga | HttpError> {
    const res: ScrapedManga = {
        mangaInfo: {
            title: null,
            altTitles: null,
            poster: null,
            status: null,
            type: null,
            description: null,
            author: null,
            published: null,
            genres: [],
            rating: null,
            chapters: [],
        },
        relatedManga: [],
        similarManga: [],
    };

    try {
        const content = await client.get(`/manga/${id}`);

        const $ = load(content.data);

        const mangaInfo: MangaDetails = {
            title: $('h1[itemprop="name"]').text().trim(),
            altTitles: $('h1[itemprop="name"]').siblings('h6').text().trim(),
            poster: $('.poster img')?.attr('src')?.trim() || null,
            status: $('.info > p').first().text().trim(),
            type: $('.min-info a').first().text().trim(),
            description: $('.description').text().replace('Read more +', '').trim(),
            author: $('.meta div:contains("Author:") a').text().trim(),
            published: $('.meta div:contains("Published:")').text().replace('Published:', '').trim(),
            genres: $('.meta div:contains("Genres:") a').map((i: number, el: Element) => $(el).text().trim()).get(),
            rating: $('.rating-box .live-score').text().trim(),
        };

        // Fetch additional data from AniList
        if (mangaInfo.title) {
            const anilistData = await searchAniList(mangaInfo.title);
            
            if (anilistData) {
                // Add complete AniList data to response
                res.anilistInfo = {
                    id: anilistData.id,
                    title: {
                        romaji: anilistData.title.romaji,
                        english: anilistData.title.english,
                        native: anilistData.title.native,
                    },
                    description: anilistData.description?.replace(/<[^>]*>/g, '').trim() || null,
                    coverImage: {
                        large: anilistData.coverImage?.large || null,
                        extraLarge: anilistData.coverImage?.extraLarge || null,
                    },
                    bannerImage: anilistData.bannerImage || null,
                    genres: anilistData.genres || [],
                    tags: anilistData.tags?.map((tag: any) => tag.name) || [],
                    averageScore: anilistData.averageScore,
                    popularity: anilistData.popularity,
                    status: anilistData.status,
                    chapters: anilistData.chapters,
                    volumes: anilistData.volumes,
                    startDate: anilistData.startDate,
                    endDate: anilistData.endDate,
                    synonyms: anilistData.synonyms || [],
                    siteUrl: anilistData.siteUrl,
                };
            }
        }

        // Scraping Similar Manga (Trending)
        $('section.side-manga.default-style div.original.card-sm.body a.unit').each((i: number, el: Element) => {
            const manga: RelatedManga = {
                id: $(el).attr('href')?.split('/').pop() || null,
                name: $(el).find('.info h6').text().trim() || null,
                poster: $(el).find('.poster img').attr('src')?.trim() || null,
            };
            res.similarManga.push(manga);
        });

        res.mangaInfo = mangaInfo;

        return res;
    } catch (err: any) {
        if (err instanceof AxiosError) {
            throw createHttpError(err?.response?.status || 500, err?.response?.statusText || 'Something went wrong');
        }
        throw createHttpError.InternalServerError(err?.message);
    }
}

export default scrapeMangaInfo;