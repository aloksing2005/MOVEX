import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const uri = process.env.MONGODB_URI;
if (!uri) {
  console.error('FAIL: MONGODB_URI missing');
  process.exit(1);
}

await mongoose.connect(uri);
const dbName = mongoose.connection.db.databaseName;
if (dbName !== 'movex_staging') {
  console.error(`FATAL: Connected to ${dbName}, expected movex_staging`);
  process.exit(1);
}

const ride = await mongoose.connection.db.collection('riderequests').findOne({
  _id: new mongoose.Types.ObjectId('6ad5059970da28e2ad0ebbd6')
});

console.log('--- TEST RIDE FULL DOCUMENT ---');
console.log(JSON.stringify(ride, null, 2));

const driverProfile = await mongoose.connection.db.collection('driverprofiles').findOne({
  user: new mongoose.Types.ObjectId('6ad5025837e38ba7dd5050d3')
});
console.log('--- DRIVER PROFILE ---');
console.log(JSON.stringify(driverProfile, null, 2));

await mongoose.disconnect();
