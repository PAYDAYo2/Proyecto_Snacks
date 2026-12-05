FROM node:24.18.0

WORKDIR /myapp
COPY package.json package-lock.json ./
RUN npm ci

COPY . .
EXPOSE 3000
CMD ["node", "src/app.js"]
