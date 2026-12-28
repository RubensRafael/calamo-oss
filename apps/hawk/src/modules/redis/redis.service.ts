import { Inject, Injectable } from '@nestjs/common';
import type { RedisArgument, RedisClientType } from 'redis';
import {
  REDIS_CLIENT,
  type RedisKey,
  type RedisValueMap,
} from './redis.constants';

@Injectable()
export class RedisClientService {
  constructor(@Inject(REDIS_CLIENT) private readonly client: RedisClientType) {}

  set<K extends RedisKey>(
    key: K,
    value: RedisValueMap[K] extends string ? RedisValueMap[K] : RedisArgument,
    ttlSeconds?: number,
  ): Promise<unknown> {
    return this.client.set(
      key,
      value,
      ttlSeconds ? { EX: ttlSeconds } : undefined,
    );
  }

  get<K extends RedisKey>(key: K): Promise<RedisValueMap[K] | null> {
    return this.client.get(key) as Promise<RedisValueMap[K] | null>;
  }

  setObject<K extends RedisKey>(
    key: K,
    value: RedisValueMap[K],
    ttlSeconds?: number,
  ): Promise<unknown> {
    return this.client.set(
      key,
      JSON.stringify(value),
      ttlSeconds ? { EX: ttlSeconds } : undefined,
    );
  }

  async getObject<K extends RedisKey>(
    key: K,
  ): Promise<RedisValueMap[K] | null> {
    const data = await this.client.get(key);
    return data ? (JSON.parse(data) as RedisValueMap[K]) : null;
  }

  incr(key: RedisKey): Promise<number> {
    return this.client.incr(key);
  }

  expire(key: RedisKey, ttlSeconds: number): Promise<unknown> {
    return this.client.expire(key, ttlSeconds);
  }

  del(key: RedisKey): Promise<unknown> {
    return this.client.del(key);
  }

  async exists(key: RedisKey): Promise<boolean> {
    return Boolean(await this.client.exists(key));
  }
}
