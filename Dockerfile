# Murr: закрытая витрина и админка как один веб-сервис.
# Нужны переменные PUBLIC_ORIGIN, MURR_PASSWORD и DATABASE_URL, см. Murr-sslip/README.md.
FROM node:24-bookworm-slim

# Витрина открыта посетителям, админка остаётся под паролем. MURR_STOREFRONT=private закрывает и витрину.
ENV NODE_ENV=production PORT=3000 DATA_DIR=/data MURR_STOREFRONT=public
WORKDIR /srv
COPY Murr-sslip/package.json Murr-sslip/package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund && npm cache clean --force
COPY Murr-sslip/container.mjs ./
COPY Murr-sslip/app/ ./app/
RUN mkdir -m 700 /data && chown node:node /data

VOLUME /data
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD ["node","-e","fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/healthz').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]

# Стартует от root только чтобы отдать каталог /data пользователю node, затем сбрасывает права.
CMD ["node","container.mjs"]
