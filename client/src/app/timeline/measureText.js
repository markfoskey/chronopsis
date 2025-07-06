const { createCanvas } = require('canvas');

// Create a canvas
const canvas = createCanvas(500, 100);
const context = canvas.getContext('2d');

// Set font properties
context.font = '24px Arial';

// Measure the text
const text = 'Hello world';
const metrics = context.measureText(text);

// Output the results
console.log('Width:', metrics.width);
