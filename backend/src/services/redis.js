import Redis from 'ioredis'

let redis

export const initRedis = async () => {
  redis = new Redis(process.env.REDIS_URL, {
    maxRetriesPerRequest: 3,
    retryStrategy: (times) => Math.min(times * 100, 3000)
  })

  await redis.ping()
  console.log('✅ Redis connecté')
  return redis
}

export const getRedis = () => redis
