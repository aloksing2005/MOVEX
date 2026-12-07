/**
 * MOVEX — Premium Animated Public Landing Page Verification Suite
 *
 * Verifies:
 *  1. Hero section ("Move Smarter. Move Faster. Move with MOVEX."), animated city skyline backdrop,
 *     route map, all 5 animated fleet vehicles, "Get Started", and "Explore Services" CTAs
 *  2. All 6 Animated Services cards (Bike Rides ₹12/km, Auto Rides ₹18/km, Car Rides ₹25/km,
 *     Electric Rickshaw ₹5/km, Parcel Delivery, Room Shifting)
 *  3. How MOVEX Works 4 animated steps + Why Choose MOVEX 6 feature cards & verified counters
 *  4. Navbar links (MOVEX logo, Home, Services, About Us, Contact, Login, Sign Up, Driver Portal, Admin Login)
 *  5. Glassmorphism & prefers-reduced-motion accessibility CSS rules + Footer links + Role Routing
 */

import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../..');

const homeSrc = fs.readFileSync(path.join(repoRoot, 'client/src/pages/HomePage.jsx'), 'utf8');
const heroSceneSrc = fs.readFileSync(path.join(repoRoot, 'client/src/components/landing/HeroMobilityScene.jsx'), 'utf8');
const vehiclesSrc = fs.readFileSync(path.join(repoRoot, 'client/src/components/landing/VehicleIllustrations.jsx'), 'utf8');
const footerSrc = fs.readFileSync(path.join(repoRoot, 'client/src/components/Footer.jsx'), 'utf8');
const cssSrc = fs.readFileSync(path.join(repoRoot, 'client/src/index.css'), 'utf8');
const appSrc = fs.readFileSync(path.join(repoRoot, 'client/src/App.jsx'), 'utf8');
const navbarSrc = fs.readFileSync(path.join(repoRoot, 'client/src/components/Navbar.jsx'), 'utf8');

describe('1. MOVEX Animated Landing Page Content & Structure', () => {
  test('1.1 Hero displays required headline, passenger/parcel/room-shifting subtitle, city skyline, vehicles & CTAs', () => {
    assert.ok(homeSrc.includes('Move Smarter. Move Faster. Move with'), 'Hero headline prefix missing');
    assert.ok(homeSrc.includes('MOVEX.'), 'Hero headline brand ending missing');
    assert.ok(homeSrc.includes('passenger rides'), 'Hero subtitle must mention passenger rides');
    assert.ok(homeSrc.includes('parcel delivery'), 'Hero subtitle must mention parcel delivery');
    assert.ok(homeSrc.includes('room shifting'), 'Hero subtitle must mention room shifting');
    assert.ok(homeSrc.includes('Get Started'), 'Hero Get Started CTA missing');
    assert.ok(homeSrc.includes('Explore Services'), 'Hero Explore Services CTA missing');

    assert.ok(heroSceneSrc.includes('hero-city-skyline'), 'Animated city skyline SVG missing in hero');
    for (const vehicle of ['Bike', 'Auto Rickshaw', 'Car', 'Electric Rickshaw', 'Mini Truck']) {
      assert.ok(heroSceneSrc.includes(vehicle), `Hero scene missing vehicle: ${vehicle}`);
    }
    assert.ok(vehiclesSrc.includes('BikeSvg'), 'BikeSvg illustration missing');
    assert.ok(vehiclesSrc.includes('AutoRickshawSvg'), 'AutoRickshawSvg illustration missing');
    assert.ok(vehiclesSrc.includes('CarSvg'), 'CarSvg illustration missing');
    assert.ok(vehiclesSrc.includes('ElectricRickshawSvg'), 'ElectricRickshawSvg illustration missing');
    assert.ok(vehiclesSrc.includes('MiniTruckSvg'), 'MiniTruckSvg illustration missing');
  });

  test('1.2 Animated Services section displays all 6 required service cards and verified rates', () => {
    for (const phrase of [
      'Bike Rides',
      '₹12/km',
      'Auto Rides',
      '₹18/km',
      'Car Rides',
      '₹25/km',
      'Electric Rickshaw',
      '₹5/km',
      'Parcel Delivery',
      'Bike, Electric Rickshaw and Truck.',
      'Room Shifting',
      'Mini Truck and moving services',
    ]) {
      assert.ok(homeSrc.includes(phrase), `Missing required service card text: ${phrase}`);
    }
  });

  test('1.3 How MOVEX Works (4 steps), Why Choose MOVEX (6 feature cards & counters) & Driver Partner Portal match requirements', () => {
    for (const step of [
      'Select your service.',
      'Enter pickup and destination.',
      'Choose your vehicle.',
      'Book and track your ride.',
    ]) {
      assert.ok(homeSrc.includes(step), `Missing How MOVEX Works step: ${step}`);
    }

    for (const feature of [
      'Affordable Pricing',
      'Live Ride Tracking',
      'Verified Drivers',
      'Secure Payments',
      'Parcel Delivery',
      'Easy Room Shifting',
    ]) {
      assert.ok(homeSrc.includes(feature), `Missing Why Choose feature: ${feature}`);
    }

    for (const counterLabel of [
      'Services Offered',
      'Vehicle Categories',
      'Booking Workflow',
      'Platform Commission (Demo)',
    ]) {
      assert.ok(homeSrc.includes(counterLabel), `Missing verified animated counter: ${counterLabel}`);
    }

    assert.ok(homeSrc.includes('Drive with MOVEX'));
    assert.ok(homeSrc.includes('Join MOVEX as a Driver Partner and start earning with your vehicle.'));
  });
});

describe('2. Glassmorphism, Accessibility, Navbar, Footer & Routing Integrity', () => {
  test('2.1 CSS defines GPU animations, glassmorphism utilities, skyline motion, and prefers-reduced-motion: reduce', () => {
    assert.ok(cssSrc.includes('@keyframes movex-logo-entrance'));
    assert.ok(cssSrc.includes('@keyframes movex-route-draw'));
    assert.ok(cssSrc.includes('@keyframes movex-lane-drive'));
    assert.ok(cssSrc.includes('@keyframes movex-skyline-drift'));
    assert.ok(cssSrc.includes('.movex-glass-dark'));
    assert.ok(cssSrc.includes('.movex-glass-light'));
    assert.ok(cssSrc.includes('backdrop-filter: blur'));
    assert.ok(cssSrc.includes('@media (prefers-reduced-motion: reduce)'));
  });

  test('2.2 Navbar includes Home, Services, About Us, Contact, Login, Sign Up, Driver Portal, Admin Login & mobile hamburger', () => {
    assert.ok(navbarSrc.includes("position: 'sticky'"));
    assert.ok(navbarSrc.includes('id="nav-hamburger"'));
    assert.ok(navbarSrc.includes('id="mobile-menu"'));
    assert.ok(navbarSrc.includes("label: 'Home'"));
    assert.ok(navbarSrc.includes("label: 'Services'"));
    assert.ok(navbarSrc.includes("label: 'About Us'"));
    assert.ok(navbarSrc.includes("label: 'Contact'"));
    assert.ok(/>\s*Login\s*<\/Link>/.test(navbarSrc), 'Navbar Login link text missing');
    assert.ok(/>\s*Sign Up\s*<\/Link>/.test(navbarSrc), 'Navbar Sign Up link text missing');
    assert.ok(navbarSrc.includes('id="nav-driver-portal-btn"'));
    assert.ok(navbarSrc.includes('id="nav-admin-login-link"'));
    assert.ok(navbarSrc.includes('id="nav-mobile-admin-login-link"'));
    assert.ok(navbarSrc.includes('to="/admin/login"'));

    for (const linkLabel of [
      'About MOVEX',
      'Contact Us',
      'Help &amp; Support',
      'Terms &amp; Conditions',
      'Privacy Policy',
      'Passenger Login',
      'Driver Portal',
      'Admin Login',
    ]) {
      assert.ok(footerSrc.includes(linkLabel), `Footer missing link: ${linkLabel}`);
    }

    for (const routePath of [
      'path="/"',
      'path="/services"',
      'path="/help"',
      'path="/terms"',
      'path="/privacy"',
      'path="/login"',
      'path="/register"',
      'path="/customer/dashboard"',
      'path="/driver/dashboard"',
      'path="/admin/login"',
      'path="/admin/dashboard"',
    ]) {
      assert.ok(appSrc.includes(routePath), `App.jsx missing route: ${routePath}`);
    }
  });
});
