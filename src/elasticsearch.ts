import { Client } from '@elastic/elasticsearch';
import { ClusterHealthHealthResponseBody, GetResponse } from '@elastic/elasticsearch/lib/api/types';
import { ISellerGig, winstonLogger } from '@SiarhKul/jobber-shared';
import { Logger } from 'winston';
import { config } from './configuration';

const log: Logger = winstonLogger(
  `${config.ELASTIC_SEARCH_URL}`,
  'authServiceElasticSearchServer',
  'debug'
);

export const elasticSearchClient = new Client({
  node: `${config.ELASTIC_SEARCH_URL}`
});

export async function checkConnection(): Promise<void> {
  let isConnected = false;

  while (!isConnected) {
    try {
      const health: ClusterHealthHealthResponseBody = await elasticSearchClient.cluster.health({});

      log.info(`Auth Elasticsearch health status-${health.status}`);

      isConnected = true;
    } catch (error) {
      log.error('Auth Elasticsearch connection failed. Retrying in 5 seconds.', error);

      await new Promise((resolve) => setTimeout(resolve, 5000));
    }
  }
}

export async function checkIfIndexExist(indexName: string): Promise<boolean> {
  const result: boolean = await elasticSearchClient.indices.exists({ index: indexName });
  return result;
}

export async function createIndex(indexName: string): Promise<void> {
  try {
    const result: boolean = await checkIfIndexExist(indexName);

    if (result) {
      log.info(`Index "${indexName}" already exists.`);
    } else {
      await elasticSearchClient.indices.create({ index: indexName });
      await elasticSearchClient.indices.refresh({ index: indexName });
      log.info(`Created index ${indexName}`);
    }
  } catch (error) {
    log.error(`An error occurred while creating the index ${indexName}`);
    log.log('error', 'AuthService createIndex() method error:', error);
  }
}

export async function getDocumentById(index: string, gigId: string): Promise<ISellerGig> {
  try {
    const result: GetResponse = await elasticSearchClient.get({
      index,
      id: gigId
    });
    return result._source as ISellerGig;
  } catch (error) {
    log.log('error', 'AuthService elasticsearch getDocumentById() method error:', error);
    return {} as ISellerGig;
  }
}
