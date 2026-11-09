import type { APIRoute } from 'astro';
import { GET as getDevice, POST as postDevice } from './device';

export const GET: APIRoute = async (context) => {
  return getDevice(context);
};

export const POST: APIRoute = async (context) => {
  return postDevice(context);
};
