FROM node:24-alpine

WORKDIR /app
COPY . .

ENV NODE_ENV=production
ENV PORT=5178

EXPOSE 5178
CMD ["node", "server.js"]
