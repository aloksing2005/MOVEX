import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const uri = process.env.MONGODB_URI;
await mongoose.connect(uri);

const dbName = mongoose.connection.db.databaseName;
console.log('Connected database name:', dbName);

// List collections
const collections = await mongoose.connection.db.listCollections().toArray();
console.log('Collections in database:', collections.map(c => c.name));

// Total ride requests
const rideCount = await mongoose.connection.db.collection('riderequests').countDocuments();
console.log('Total ride requests in movex_staging:', rideCount);

// Check payment records if any payment collection exists
const paymentColls = collections.filter(c => c.name.toLowerCase().includes('pay'));
console.log('Payment collections:', paymentColls.map(c => c.name));
for (const pc of paymentColls) {
  const pCount = await mongoose.connection.db.collection(pc.name).countDocuments();
  console.log(`Documents in ${pc.name}:`, pCount);
}

// Find all test rides
const testRides = await mongoose.connection.db.collection('riderequests').find({ isTestRide: true }).toArray();
console.log('Test rides count:', testRides.length);
testRides.forEach(r => {
  console.log(`Test ride: id=${r._id}, status=${r.status}, targetDriver=${r.targetDriver}, matchedDriver=${r.matchedDriver}, fare=${r.estimatedFare}`);
});

await mongoose.disconnect();
