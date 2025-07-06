import pygame

print("This is a test")

def measure_text(text, font):
    text_surface = font.render(text, True, (0, 0, 0))  # Render text on a surface
    return text_surface.get_width(), text_surface.get_height()  # Get the width and height of the rendered text

# Initialize pygame
pygame.init()

# Set the font and size
font = pygame.font.SysFont('Garamond', 24)  # You can specify your own font file and size

# Text to measure
text = "Hello, world!"

# Measure the text
text_width, text_height = measure_text(text, font)

print("Text Width:", text_width)
print("Text Height:", text_height)
