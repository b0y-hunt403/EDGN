# NGELP — National Guarantee Exchange and Lifecycle Platform


### 1. NestJS API

```bash
cd api
cp .env.example .env        
npm install
npm run seed                 
npm run dev                
```

`api/.env` is gitignored. The connection string is never compiled into the frontend bundle.

### 2. Frontend

```bash
cd ..
cp .env.local.example .env.local
npm install
npm run dev                   
```