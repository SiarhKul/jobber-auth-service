import { elasticSearchClient, getDocumentById } from '@auth/elasticsearch';
import {
  IHitsTotal,
  IPaginateProps,
  IQueryList,
  ISearchResult,
  ISellerGig
} from '@SiarhKul/jobber-shared';

export async function gigById(index: string, gigId: string): Promise<ISellerGig> {
  const gig: ISellerGig = await getDocumentById(index, gigId);

  return gig;
}

export async function gigsSearch(
  searchQuery: string,
  paginate: IPaginateProps,
  deliveryTime?: string,
  min?: number,
  max?: number
): Promise<ISearchResult> {
  const { from, size, type } = paginate;

  const queryList: IQueryList[] = [
    {
      query_string: {
        fields: [
          'username',
          'title',
          'description',
          'basicDescription',
          'basicTitle',
          'categories',
          'subCategories'
        ],
        query: `*${searchQuery}*`
      }
    },
    {
      term: {
        active: true
      }
    }
  ];

  if (deliveryTime !== undefined) {
    queryList.push({
      query_string: {
        fields: ['expectedDelivery'],
        query: `*${deliveryTime}*`
      }
    });
  }

  if (!isNaN(parseInt(`${min}`)) && !isNaN(parseInt(`${max}`))) {
    queryList.push({
      range: {
        price: {
          gte: min,
          lte: max
        }
      }
    });
  }

  const query = {
    index: 'gigs',
    size,
    query: {
      bool: {
        must: queryList
      }
    },
    sort: [{ sortId: type === 'forward' ? 'asc' : 'desc' }],
    ...(from !== '0' ? { search_after: [from] } : {})
  };
  console.log('----2', query);
  const result = await elasticSearchClient.search(query);

  const total = result.hits.total as IHitsTotal;

  return {
    total: total.value,
    hits: result.hits.hits
  };
}
